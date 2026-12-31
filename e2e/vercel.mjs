import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse, renderSync } from 'ultrahtml'
import { querySelector, querySelectorAll } from 'ultrahtml/selector'
import { arquivo } from '../src/server/arquivo.ts'
import { fontesAtivas, urlIndice } from '../src/server/observacao.ts'
const ativos = fontesAtivas()
const enderecos = new Set(ativos.map(urlIndice))
const indices = new Map(
  ativos.flatMap((f) => {
    const corpo =
      f.id === 'F31'
        ? '<a href="20200001.html" title="Acórdão de 01.01.2020">1/20</a>'
        : f.formato === 'Web'
          ? '<html><a href="/ajuda">Ajuda</a></html>'
          : f.formato === 'Atom'
            ? '<feed></feed>'
            : f.formato === 'Sitemap'
              ? '<urlset></urlset>'
              : undefined
    return corpo ? [[urlIndice(f), corpo]] : []
  }),
)
import { gerar, cifrar, ler } from '../src/data/canal.ts'
import { createHmac, randomUUID } from 'node:crypto'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { abrir } from '../src/server/db.ts'
import { publicarAutomaticamente } from '../src/server/editorial.ts'
import {
  descargas,
  leituras,
  prepararDev,
  revisao,
  tamanho,
  simular,
  substituirExternamente,
  suspenderProximaLeitura,
} from './blob-simulado.mjs'

const noRegisto = arquivo.filter((f) => !f.emInvestigacao).length
let host = 'brechas-test.example.org'
let origem = 'https://' + host
const segredo = randomUUID()
const pasta = new URL('../.vercel/output/functions/_render.func/', import.meta.url)
const config = JSON.parse(readFileSync(new URL('.vc-config.json', pasta), 'utf8'))

// Executa o ponto de entrada efetivamente empacotado para a Vercel.
registerHooks({
  resolve(nome, contexto, seguinte) {
    if (nome === '@vercel/blob')
      return { shortCircuit: true, url: new URL('./blob-simulado.mjs', import.meta.url).href }
    return seguinte(nome, contexto)
  },
})
delete process.env.BRECHAS_ORIGIN
delete process.env.BRECHAS_ADMIN_PASSWORD
delete process.env.BLOB_STORE_ID
delete process.env.BLOB_READ_WRITE_TOKEN
delete process.env.CRON_SECRET
delete process.env.VERCEL_OIDC_TOKEN
process.env.VERCEL_PROJECT_PRODUCTION_URL = host
process.env.VERCEL_ENV = 'production'
const { default: app } = await import(new URL(config.handler, pasta))
let cookie = '',
  csrf = ''
async function pedido(path, campos, auth, metodo) {
  const headers = { host, 'x-forwarded-proto': 'https', 'x-forwarded-for': '192.0.2.1' }
  if (auth) headers.authorization = 'Bearer ' + auth
  if (cookie) headers.cookie = cookie
  if (campos) headers.origin = origem
  const req = new Request(origem + path, {
    method: metodo || (campos || path === '/api/recolher' ? 'POST' : 'GET'),
    headers,
    body: campos ? new URLSearchParams({ csrf, ...campos }) : undefined,
  })
  const res = await app.fetch(req)
  return { headers: res.headers, status: res.status, html: await res.text() }
}
const login = '/admin/entrar'
const entrar = () => pedido(login, { nome: 'editor', segredo })

test('função Astro da Vercel', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-30T06:59:00Z') })
  const saida = []
  const registos = []
  for (const [metodo, nivel] of Object.entries({ log: 'info', warn: 'warning', error: 'error' })) {
    t.mock.method(console, metodo, (...args) => {
      saida.push(args.join(' '))
      if (typeof args[0] === 'string' && args[0].startsWith('{"app":"brechas.pt"')) {
        registos.push({ ...JSON.parse(args[0]), canal: nivel })
      }
    })
  }
  const doPedido = (res) => registos.filter((r) => r.pedido === res.headers.get('x-brechas-pedido'))
  const ultimo = (res) => doPedido(res).at(-1)
  const ligacoes = (res) => doPedido(res).filter((r) => r.evento === 'recolha.ligacao')
  const dominios = (res) => doPedido(res).filter((r) => r.evento === 'recolha.dominio')
  const verificarAusencia = (valor) =>
    assert.ok(valor && !saida.join('\n').includes(valor), 'Valor privado na consola')

  // A identidade de teste destina-se exclusivamente ao modelo, nunca às fontes nem aos logs.
  function simularAgente(ler, falharPrimeiro = false) {
    const oidc = randomUUID()
    process.env.VERCEL_OIDC_TOKEN = oidc
    let chamadas = 0
    const erros = []
    globalThis.fetch = async (url, options) => {
      const headers = new Headers(options?.headers)
      if (url !== 'https://ai-gateway.vercel.sh/v1/chat/completions') {
        if (headers.has('authorization') || JSON.stringify([url, [...headers], options?.body]).includes(oidc))
          erros.push('Credencial enviada à fonte.')
        return ler(url, options)
      }
      const body = JSON.parse(options.body)
      if (headers.get('authorization') !== 'Bearer ' + oidc) erros.push('Identidade incorreta no gateway.')
      const modelo = falharPrimeiro && chamadas === 1 ? 'openai/gpt-5.4-nano' : 'mistral/mistral-5-nano'
      if (options.method !== 'POST' || body.model !== modelo) erros.push('Pedido de revisão inválido.')
      const articles = JSON.parse(body.messages[1].content)
      const schema = body.response_format.json_schema.schema
      if (schema.required.length !== articles.length) erros.push('Número errado de artigos.')
      const results = Object.fromEntries(
        articles.map(({ id, fields }) => {
          if (!Object.hasOwn(schema.properties, id)) erros.push('Falta uma chave do lote.')
          return [id, fields.length ? fields.map((_, n) => n) : 'review']
        }),
      )
      chamadas++
      if (falharPrimeiro && chamadas === 1) return new Response(null, { status: 503 })
      return Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(results) } }],
      })
    }
    // A aplicação recupera de erros de rede. As verificações decorrem fora de fetch.
    return () => {
      assert.deepEqual(erros, [])
      assert.ok(chamadas > 0)
      verificarAusencia(oidc)
    }
  }

  await t.test('sem segredos, o site funciona em modo de demonstração e a edição fica fechada', async () => {
    assert.equal(config.runtime, 'nodejs24.x')
    const home = await pedido('/')
    assert.equal(home.status, 200)
    assert.ok(!('blob' in ultimo(home)))
    assert.match(home.html, /Demonstração de leitura/)
    assert.doesNotMatch(home.html, /<vercel-analytics/)
    assert.match(home.html, /Worten/)
    assert.match(home.headers.get('x-robots-tag'), /noindex/)
    assert.match((await pedido('/brecha/worten-2026-11-12')).html, /Para a organização/)
    assert.doesNotMatch((await pedido(login)).html, /name="segredo"/)
    assert.equal((await entrar()).status, 503)
    assert.equal(revisao(), 0)
  })
  process.env.BLOB_STORE_ID = 'store_teste'
  process.env.BRECHAS_ADMIN_PASSWORD = segredo
  await t.test('as pré-visualizações nunca tocam nos dados de produção', async () => {
    process.env.VERCEL_ENV = 'preview'
    simular('leitura')
    assert.match((await pedido('/')).html, /Demonstração de leitura/)
    assert.equal((await entrar()).status, 503)
    simular('')
    process.env.VERCEL_ENV = 'production'
  })
  let url, publica
  await t.test('primeira entrada em produção, armazenamento privado e seis rascunhos', async () => {
    const inicial = await pedido('/')
    assert.doesNotMatch(inicial.html, /Worten|Demonstração de leitura/)
    assert.match(inicial.html, /Ainda não há notícias publicadas/)
    assert.match(inicial.html, /href="\/verificar#apoio"/)
    assert.doesNotMatch(inicial.html, /name="q"/)
    assert.match((await pedido(login)).html, /name="segredo"/)
    for (const url of ['/admin/pistas', '/admin/agente']) assert.equal((await pedido(url)).status, 302)
    const resp = await entrar()
    assert.equal(resp.status, 303)
    assert.ok(tamanho() > 0)
    assert.equal(ultimo(resp).blob.gravacoes, 1)
    assert.equal(ultimo(resp).blob.bytes_escritos, tamanho())
    assert.equal(ultimo(resp).blob.tamanho_bytes, tamanho())
    const header = resp.headers.get('set-cookie')
    assert.ok(header?.includes('Secure') && header.includes('HttpOnly'))
    cookie = header.split(';')[0]
    const painel = await pedido('/admin')
    assert.equal(painel.status, 200)
    assert.match(painel.html, /Rascunho \(6\)/)
    csrf = painel.html.match(/name="csrf"\s+value="([a-f0-9]+)"/)?.[1]
    url = painel.html.match(/href="(\/admin\/worten-[a-f0-9]+)"/)?.[1]
    assert.ok(csrf && url)
    publica = url.replace('/admin/', '/brecha/')
    assert.equal((await pedido(publica)).status, 404)
  })
  await t.test('conflitos e falhas de persistência não são confirmados ao editor', async () => {
    const antes = revisao()
    simular('entre-leituras')
    assert.equal((await pedido(url, { acao: 'rever', versao: 1 })).status, 409)
    simular('concorrencia')
    assert.equal((await pedido(url, { acao: 'rever', versao: 1 })).status, 409)
    simular('escrita')
    const falha = await pedido(url, { acao: 'rever', versao: 1 })
    assert.equal(falha.status, 503)
    assert.equal(ultimo(falha).blob.gravacoes, 0)
    assert.equal(ultimo(falha).blob.bytes_escritos, 0)
    simular('leitura')
    const home = await pedido('/')
    assert.equal(home.status, 503)
    assert.doesNotMatch(home.html, /Worten/)
    simular('')
    assert.equal(revisao(), antes)
    assert.match((await pedido(url)).html, /Rascunho/)
  })
  await t.test('decisões conservadas entre pedidos e consulta pública só depois de publicar', async () => {
    assert.equal((await pedido(url, { acao: 'rever', versao: 1 })).status, 303)
    assert.equal((await pedido(url, { acao: 'aprovar', versao: 2, conferido: 'sim' })).status, 303)
    assert.equal((await pedido(publica)).status, 404)
    assert.equal((await pedido(url, { acao: 'publicar', versao: 3 })).status, 303)
    const antes = revisao()
    for (const path of ['/', '/entidades', publica]) {
      const r = await pedido(path)
      assert.equal(r.status, 200)
      assert.match(r.html, /Worten/)
      assert.doesNotMatch(r.html, /Dominios.pt|Histórico editorial|Rascunho/)
    }
    assert.equal(revisao(), antes)
    const pausa = suspenderProximaLeitura()
    const leitura = pedido(publica)
    await pausa.iniciada
    try {
      assert.equal((await pedido(url, { acao: 'retirar', versao: 4, motivo: 'Correção' })).status, 303)
    } finally {
      pausa.retomar()
    }
    assert.equal((await leitura).status, 404)
    assert.equal((await pedido(publica)).status, 404)
  })
  await t.test('uma saída já gravada revoga a sessão mesmo que se perca a resposta da escrita', async () => {
    const antes = revisao()
    simular('resposta-perdida')
    const saida = await pedido('/admin/sair', {})
    assert.equal(saida.status, 303)
    const blob = ultimo(saida).blob
    assert.equal(blob.get_200, 2) // leitura inicial e confirmação da escrita
    assert.equal(blob.escrita_304, 1)
    assert.equal(blob.cache_304, 0)
    assert.equal(blob.gravacoes, 1)
    assert.equal(blob.bytes_escritos, tamanho())
    simular('')
    assert.equal(revisao(), antes + 1)
    assert.equal((await pedido('/admin')).status, 302)
    const resp = await entrar()
    assert.equal(resp.status, 303)
    cookie = resp.headers.get('set-cookie').split(';')[0]
    assert.equal((await pedido('/admin')).status, 200)
  })
  await t.test(
    'o job exige autenticação, só corre em produção e permite revisão e execução manual',
    async () => {
      const rota = '/api/recolher'
      const token = randomUUID()
      const antes = revisao()
      assert.equal((await pedido(rota, null, token, 'GET')).status, 405)
      assert.equal((await pedido(rota)).status, 401)
      process.env.CRON_SECRET = token
      assert.equal((await pedido(rota, null, randomUUID())).status, 401)
      assert.equal((await pedido(rota, { sql: 'invalido' }, token)).status, 400)
      process.env.VERCEL_ENV = 'preview'
      assert.equal((await pedido(rota, null, token)).status, 503)
      assert.equal(revisao(), antes)
      process.env.VERCEL_ENV = 'production'
      const cedo = await pedido(rota, null, token)
      assert.equal(JSON.parse(cedo.html).estado, 'fora do horário')
      assert.equal(revisao(), antes)
      t.mock.timers.tick(10 * 60_000)
      csrf = (await pedido('/admin')).html.match(/name="csrf"\s+value="([a-f0-9]+)"/)?.[1]
      assert.ok(csrf)
      const original = globalThis.fetch
      const iniciou = Promise.withResolvers()
      const avancar = Promise.withResolvers()
      const verificarIA = simularAgente(async (url, options) => {
        iniciou.resolve()
        await avancar.promise
        assert.equal(options.redirect, 'manual')
        if (url.includes('pplware')) return new Response('Indisponível', { status: 503 })
        if (url.includes('haveibeenpwned')) return new Response('[]')
        if (url.includes('hn.algolia.com')) return Response.json({ hits: [] })
        if (indices.has(url)) return new Response(indices.get(url))
        if (!enderecos.has(url)) {
          if (url.endsWith('_n1111') || url.endsWith('nova-noticia/'))
            return new Response(
              '<article><h1>Credibom confirma fuga de dados pessoais</h1><p>O Credibom confirmou uma fuga de dados pessoais em Portugal. Os dados expostos incluem nome e email. ' +
                new URL(url).hostname +
                '</p></article>',
            )
          return new Response(
            '<article><p>Texto sem informação nova sobre um incidente de segurança ou empresa.</p></article>',
          )
        }
        const item = url.includes('/topico/ciberseguranca/')
          ? '<item><title>Credibom confirma fuga de dados pessoais</title><link>https://eco.sapo.pt/2026/12/30/nova-noticia/</link><pubDate>' +
            new Date(Date.now() - 60000).toUTCString() +
            '</pubDate></item>'
          : url.endsWith('/economia')
            ? '<item><title>Credibom confirma fuga de dados pessoais</title><link>https://www.rtp.pt/noticias/economia/incidente-de-teste_n1111</link><pubDate>' +
              new Date(Date.now() - 60000).toUTCString() +
              '</pubDate></item>'
            : ''
        return new Response('<rss><channel>' + item + '</channel></rss>')
      })
      try {
        const emCurso = pedido(rota, null, token)
        // Manter a primeira leitura pendente até outro pedido agendado e um manual tentarem começar.
        try {
          await Promise.race([
            iniciou.promise,
            emCurso.then((r) => assert.fail('A recolha não chegou às fontes, HTTP ' + r.status)),
          ])
          const ocupada = await pedido(rota, null, token)
          assert.equal(JSON.parse(ocupada.html).estado, 'em curso')
          assert.equal(ligacoes(ocupada).length, 0)
          const simultanea = await pedido('/admin', { acao: 'recolher' })
          assert.equal(simultanea.status, 409)
          assert.equal(ligacoes(simultanea).length, 0)
        } finally {
          avancar.resolve()
        }
        const realizado = await emCurso
        verificarIA()
        assert.equal(realizado.status, 200)
        const relatorio = JSON.parse(realizado.html)
        assert.equal(relatorio.ia.modelo, 'mistral/mistral-5-nano')
        assert.equal(relatorio.ia.pedidos, 1)
        assert.equal(relatorio.historicas, arquivo.length)
        assert.equal(relatorio.publicadas, 6 + arquivo.length)
        assert.equal(relatorio.fontes.filter((f) => f.falhou).length, 2)
        const eventos = doPedido(realizado)
        assert.equal(eventos[0].evento, 'recolha.inicio')
        assert.equal(eventos.at(-1).evento, 'recolha')
        const chamadas = ligacoes(realizado)
        assert.equal(chamadas.length, ativos.length + 2)
        assert.equal(chamadas.filter((l) => l.operacao === 'artigo').length, 2)
        assert.ok(
          chamadas.every(
            (l) =>
              l.metodo === 'GET' &&
              l.iniciativa === 'horaria' &&
              l.duracao_ms >= l.resposta_ms &&
              l.resposta_ms >= 0,
          ),
        )
        const agregados = dominios(realizado)
        assert.equal(agregados.length, new Set(ativos.map((f) => new URL(urlIndice(f)).hostname)).size)
        assert.equal(
          agregados.reduce((n, d) => n + d.pedidos, 0),
          chamadas.length,
        )
        assert.equal(relatorio.dominios.length, agregados.length)
        assert.ok(agregados.every((d) => d.gravacao === 'confirmada'))
        const ppl = agregados.find((d) => d.dominio === 'pplware.sapo.pt')
        assert.deepEqual(ppl.fontes, ['F04', 'F05'])
        assert.equal(ppl.estado, 'falha')
        assert.deepEqual(ppl.http, { 503: 2 })
        assert.equal(ppl.falhas, 2)
        assert.equal(ppl.publicadas, 0)
        for (const host of ['www.rtp.pt', 'eco.sapo.pt']) {
          const d = agregados.find((d) => d.dominio === host)
          assert.equal(d.estado, 'ok')
          assert.equal(d.publicadas, 1)
          assert.equal(d.atualizadas, 0)
          assert.ok(d.http[200] >= 2)
        }
        assert.ok(
          chamadas
            .filter((l) => l.dominio === 'pplware.sapo.pt')
            .every((l) => l.status === 503 && l.motivo === 'http_503' && l.nivel === 'warning'),
        )
        const resumo = ultimo(realizado)
        assert.equal(resumo.iniciativa, 'horaria')
        assert.equal(resumo.blob.get_200, 2) // reserva e confirmação independente
        assert.equal(resumo.blob.gravacoes, 2)
        assert.equal(resumo.blob.escrita_304, 1)
        assert.equal(resumo.blob.cache_304, 0)
        assert.equal(resumo.blob.tamanho_bytes, tamanho())
        assert.equal(resumo.nivel, 'warning')
        assert.equal(resumo.status, 200)
        assert.equal(resumo.publicadas, relatorio.publicadas)
        assert.equal(resumo.ligacoes.pedidos, chamadas.length)
        assert.equal(resumo.ligacoes.dominios, agregados.length)
        assert.equal(resumo.ligacoes.falhas, 2)
        assert.deepEqual(resumo.fontes, {
          total: ativos.length,
          lidas: 2 + ativos.filter((f) => f.formato === 'Web').length,
          selecionadas: 1,
          falhas: [
            { id: 'F04', nome: 'Pplware · Ciberataques', motivo: 'http_503' },
            { id: 'F05', nome: 'Pplware · Fugas', motivo: 'http_503' },
          ],
        })
        const home = (await pedido('/')).html
        assert.match(home, /Por validar/)
        assert.doesNotMatch(home, /Worten/)
        const id = home.match(/href="\/brecha\/(credibom-[a-f0-9]+)"/)?.[1]
        assert.ok(id)
        assert.match((await pedido('/brecha/' + id)).html, /publicada automaticamente/)
        const painel = (await pedido('/admin')).html
        assert.match(painel, /Recolher agora/)
        assert.match(painel, /Ligações por domínio/)
        assert.match(painel, /pplware\.sapo\.pt/)
        assert.ok(painel.includes(relatorio.ronda))
        assert.ok(!home.includes(relatorio.ronda))
        assert.doesNotMatch(home, /Ligações por domínio/)
        csrf = painel.match(/name="csrf"\s+value="([a-f0-9]+)"/)?.[1]
        assert.ok(csrf)
        assert.equal((await pedido('/admin', { acao: 'recolher', csrf: 'invalido' })).status, 403)
        t.mock.timers.tick(60_000)
        const manual = await pedido('/admin', { acao: 'recolher' })
        assert.equal(manual.status, 303)
        assert.equal(ultimo(manual).iniciativa, 'manual')
        assert.equal(ultimo(manual).blob.get_200, 3) // sessão editorial, reserva e confirmação
        assert.equal(ultimo(manual).blob.gravacoes, 2)
        assert.equal(ultimo(manual).publicadas, 0)
        assert.equal(ultimo(manual).atualizadas, 0)
        assert.ok(ligacoes(manual).some((l) => l.operacao === 'seguimento' && l.iniciativa === 'manual'))
        const historico = await pedido('/admin?ronda=' + encodeURIComponent(relatorio.quando))
        assert.ok(historico.html.includes(relatorio.ronda))
        assert.match((await pedido('/admin')).html, /0 publicadas/)
        assert.equal(
          (await pedido('/admin/' + id, { acao: 'validar', versao: 1, conferido: 'sim' })).status,
          303,
        )
        assert.doesNotMatch((await pedido('/brecha/' + id)).html, /publicada automaticamente/)
        const anterior = revisao()
        const repetida = await pedido(rota, null, token)
        assert.equal(ligacoes(repetida).length, 0)
        assert.equal(dominios(repetida).length, 0)
        const repeticao = JSON.parse(repetida.html)
        assert.equal(repeticao.publicadas, 0)
        assert.equal(repeticao.estado, 'já concluída')
        assert.equal(revisao(), anterior)
        verificarAusencia(token)
        verificarAusencia('incidente-de-teste_n1111')
        verificarIA()
      } finally {
        delete process.env.VERCEL_OIDC_TOKEN
        globalThis.fetch = original
        delete process.env.CRON_SECRET
      }
    },
  )
  await t.test('alegação identificada na pesquisa e excluída dos totais', async () => {
    const rota = '/brecha/ccdr-centro-2026-12-29'
    const ficha = await pedido(rota)
    assert.equal(ficha.status, 200)
    assert.match(ficha.html, /Em investigação editorial/)
    assert.match(ficha.html, /id_post=41572/)
    assert.doesNotMatch(ficha.html, /href="\/entidade\/ccdr-centro"/)
    assert.doesNotMatch(ficha.html, /id="outros-casos"/)
    const procura = (await pedido('/?q=CCDRC')).html
    assert.ok(procura.includes(rota))
    assert.doesNotMatch(procura, /Não encontrámos resultados/)
    for (const path of [
      '/estatisticas',
      '/dados/registo.json',
      '/dados/registo.csv',
      '/entidades',
      '/relatorio/2026',
    ])
      assert.doesNotMatch((await pedido(path)).html, /CCDRC|ccdr-centro-2026-12-29/)
    const pista = JSON.parse((await pedido('/dados/acompanhamento.json')).html).find(
      (f) => f.entidade === 'CCDR Centro',
    )
    assert.equal(pista.estado, 'Em investigação')
    assert.equal(pista.certeza, 'Exposição por confirmar')
    assert.match((await pedido('/rss.xml')).html, /\[Em investigação\] CCDR Centro/)
    assert.ok((await pedido('/sitemap.xml')).html.includes(rota))
    const fontes = await pedido('/fontes')
    assert.equal(fontes.status, 200)
    assert.match(fontes.html, /Hacker News/)
    assert.match(fontes.html, /RansomFeedNews/)
    assert.match(fontes.html, /Fontes para consulta manual/)
  })
  await t.test('a pesquisa parcial preserva os filtros, a paginação e os limites de publicação', async () => {
    for (const consulta of [
      'q=repsol',
      'q=CCDRC',
      'vista=instituicoes&ano=2026',
      'vista=empresas&coima=com&ordem=coima',
      'pagina=2',
      'q=sem-correspondencia%3Cscript%3E',
    ]) {
      const pagina = await pedido('/?' + consulta)
      const parte = await pedido('/api/pesquisa?' + consulta)
      assert.equal(parte.status, 200)
      assert.match(parte.headers.get('cache-control'), /no-store/)
      assert.match(parte.headers.get('x-robots-tag'), /noindex/)
      assert.doesNotMatch(parte.html, /<html|<form|<script|<vercel-analytics|Histórico editorial|Rascunho/i)
      assert.equal(ultimo(parte).resultados, ultimo(pagina).resultados)
      if (consulta.includes('q=')) assert.equal(ultimo(parte).evento, 'pesquisa')
      const completa = parse(pagina.html)
      const parcial = parse(parte.html)
      for (const seletor of ['#vistas', '#resultados']) {
        const bloco = querySelector(parcial, seletor)
        assert.ok(bloco)
        assert.equal(renderSync(bloco), renderSync(querySelector(completa, seletor)), consulta)
      }
    }
    verificarAusencia('sem-correspondencia')
    assert.equal((await pedido('/api/pesquisa', {})).status, 405)
  })
  await t.test('consulta de pistas é privada, seletiva e não publica notícias', async () => {
    const rota = '/admin/pistas'
    const original = globalThis.fetch
    const vistas = []
    const titulo = 'Cyberattack in Portugal · Exemplo privado'
    const antes = (await pedido('/dados/registo.json')).html
    try {
      globalThis.fetch = async (url) => {
        vistas.push(url)
        if (url.includes('hn.algolia.com'))
          return Response.json({
            hits: [
              {
                objectID: '5678',
                _tags: ['story'],
                created_at: new Date(Date.now() - 60000).toISOString(),
                title: titulo,
              },
            ],
          })
        return new Response('<rss><channel></channel></rss>')
      }
      const prompt = await pedido('/admin/agente')
      assert.match(prompt.html, /RansomFeedNews/)
      assert.match(prompt.html, /SIMULAÇÃO/)
      const catalogo = JSON.parse((await pedido('/admin/agente?ficheiro=fontes')).html)
      assert.equal(catalogo.publicacao_automatica, true)
      assert.equal(catalogo.periodicidade_horas, 2)
      assert.deepEqual(
        catalogo,
        JSON.parse(readFileSync(new URL('../docs/brechas-pt-fontes.json', import.meta.url), 'utf8')),
      )
      const html = await pedido('/admin/agente?ficheiro=pesquisa')
      assert.equal(html.status, 200)
      assert.match(html.headers.get('content-disposition'), /attachment; filename="brechas-pt-pesquisa.html"/)
      const pacote = JSON.parse(html.html.match(/id="pacote">([\s\S]*?)<\/script>/)[1])
      assert.equal(pacote.prompt, prompt.html)
      assert.deepEqual(pacote.data, catalogo)
      assert.equal((await pedido(rota, { acao: 'hn', csrf: 'invalido' })).status, 403)
      assert.equal(vistas.length, 0)
      const consulta = await pedido(rota, { acao: 'hn' })
      assert.equal(consulta.status, 303)
      assert.equal(ultimo(consulta).pistas, 1)
      assert.ok((await pedido('/admin')).html.includes(ultimo(consulta).pedido))
      assert.equal(ligacoes(consulta).length, 2)
      assert.equal(dominios(consulta).find((d) => d.dominio === 'hn.algolia.com').pistas, 1)
      assert.equal(dominios(consulta).find((d) => d.dominio === 'news.ycombinator.com').pistas, 0)
      verificarAusencia('hitsPerPage')
      verificarAusencia('query=Portugal')
      assert.equal(ultimo(consulta).publicadas, 0)
      assert.deepEqual(
        vistas.map((url) => new URL(url).hostname),
        ['news.ycombinator.com', 'hn.algolia.com'],
      )
      assert.ok((await pedido(rota)).html.includes(titulo))
      const rascunho = (await pedido('/admin/nova?pista=hn-5678')).html
      assert.match(rascunho, /news.ycombinator.com\/item\?id=5678/)
      assert.match(rascunho, /emInvestigacao[^>]*checked/)
      assert.equal((await pedido(rota, { acao: 'arquivar', id: 'hn-5678' })).status, 303)
      assert.equal(ultimo(await pedido(rota, { acao: 'hn' })).pistas, 0)
      assert.ok(!(await pedido(rota)).html.includes(titulo))
      assert.equal((await pedido(rota, { acao: 'rf' })).status, 303)
      assert.deepEqual(
        vistas.slice(-2).map((url) => new URL(url).hostname),
        ['ransomfeed.it', 'feeds.ransomfeed.it'],
      )
      assert.equal((await pedido('/dados/registo.json')).html, antes)
      for (const path of ['/', '/rss.xml', '/dados/acompanhamento.json'])
        assert.ok(!(await pedido(path)).html.includes(titulo))
      verificarAusencia(titulo)
    } finally {
      globalThis.fetch = original
    }
  })
  await t.test('logs distinguem falha de persistência e falha de todas as fontes', async () => {
    t.mock.timers.tick(2 * 3600000)
    const original = globalThis.fetch
    const token = randomUUID()
    process.env.CRON_SECRET = token
    try {
      const verificarIA = simularAgente(async (url) =>
        indices.has(url)
          ? new Response(indices.get(url))
          : !enderecos.has(url)
            ? new Response(
                url === 'https://w3.cinel.pt/incidente-de-seguranca/'
                  ? '<main><article><div class="entry-content"><p>O comunicado do CINEL não tem informação adicional sobre o incidente.</p></div></article></main>'
                  : '<article><p>Texto sem informação nova sobre um incidente de segurança ou empresa.</p></article>',
              )
            : url.includes('hn.algolia.com')
              ? Response.json({ hits: [] })
              : new Response(url.includes('haveibeenpwned') ? '[]' : '<rss><channel></channel></rss>'),
      )
      const sucesso = await pedido('/api/recolher', null, token)
      verificarIA()
      assert.equal(ultimo(sucesso).ia.estado, 'concluida')
      assert.equal(ultimo(sucesso).nivel, 'info')
      assert.equal(ultimo(sucesso).publicadas, 0)
      t.mock.timers.tick(2 * 3600000)
      const antes = revisao()
      simular('escrita')
      for (const res of [
        await pedido('/admin', { acao: 'recolher' }),
        await pedido('/api/recolher', null, token),
      ]) {
        const r = ultimo(res)
        assert.equal(r.nivel, 'error')
        assert.equal(r.fase, 'escrita')
        assert.equal(r.status, 503)
        assert.ok(!('publicadas' in r))
        assert.equal(dominios(res).length, 0)
        assert.equal(ligacoes(res).length, 0)
      }
      assert.equal(revisao(), antes)
      simular('')
      const ler = globalThis.fetch
      globalThis.fetch = async (...args) => {
        simular('escrita')
        return ler(...args)
      }
      const rejeitada = await pedido('/admin', { acao: 'recolher' })
      assert.equal(rejeitada.status, 503)
      assert.equal(ultimo(rejeitada).fase, 'escrita')
      assert.ok(!('publicadas' in ultimo(rejeitada)))
      assert.ok(dominios(rejeitada).length > 0)
      assert.ok(
        dominios(rejeitada).every(
          (d) => d.gravacao === 'nao_confirmada' && !('publicadas' in d) && !('atualizadas' in d),
        ),
      )
      simular('')
      const bloqueada = await pedido('/api/recolher', null, token)
      assert.equal(JSON.parse(bloqueada.html).estado, 'em curso')
      t.mock.timers.tick(181_000)
      globalThis.fetch = async (url) => {
        if (url.includes('haveibeenpwned')) return new Response('conteudo-reservado')
        if (url.includes('pplware')) throw new DOMException('rede-reservada', 'TimeoutError')
        throw new Error('rede-reservada')
      }
      const falha = await pedido('/api/recolher', null, token)
      const r = ultimo(falha)
      assert.equal(r.status, 503)
      assert.equal(r.nivel, 'error')
      assert.equal(r.fase, 'fontes')
      // Cada ronda relê também os comunicados oficiais das fichas existentes.
      assert.equal(r.fontes.falhas.length, ativos.length + 1)
      assert.deepEqual(
        new Set(r.fontes.falhas.map((f) => f.id)),
        new Set([...ativos.map((f) => f.id), 'entidade']),
      )
      assert.deepEqual(
        new Set(r.fontes.falhas.map((f) => f.motivo)),
        new Set(['formato', 'rede', 'tempo_limite']),
      )
      assert.ok(
        ligacoes(falha).some(
          (l) => l.motivo === 'tempo_limite' && l.status === null && l.resposta_ms === null,
        ),
      )
      assert.ok(
        ligacoes(falha).some((l) => l.motivo === 'formato' && l.status === 200 && l.estado === 'falha'),
      )
      verificarAusencia('rede-reservada')
      verificarAusencia('conteudo-reservado')
      verificarAusencia(token)
    } finally {
      globalThis.fetch = original
      simular('')
      delete process.env.VERCEL_OIDC_TOKEN
      delete process.env.CRON_SECRET
    }
  })
  await t.test(
    'as estatísticas, os filtros e os canais de consulta leem a mesma versão publicada',
    async () => {
      for (const url of [
        '/brechas',
        '/empresas',
        '/instituicoes',
        '/estatisticas',
        '/relatorio/2026',
        '/dados/registo.csv',
        '/dados/anual.csv',
        '/dados/anual.json',
        '/relatorio/2020',
        '/dados/registo.json',
        '/sitemap.xml',
        '/rss.xml',
        '/minhas-empresas',
        '/entidade/credibom',
      ]) {
        const r = await pedido(url)
        assert.equal(r.status, 200, url)
        assert.doesNotMatch(r.html, /Worten|Histórico editorial|Rascunho/)
      }
      for (const rota of ['/es', '/ca']) {
        const antiga = await pedido(rota + '?q=Teste')
        assert.equal(antiga.status, 301)
        assert.equal(antiga.headers.get('location'), '/?q=Teste')
      }
      const porAno = await pedido('/brechas/2026/setor-tecnologia')
      assert.match(porAno.html, /Dominios.pt/)
      assert.equal((await pedido('/brechas/ano-inexistente')).status, 404)
      const lista = JSON.parse((await pedido('/dados/registo.json')).html)
      assert.equal(lista.length, 6 + noRegisto)
      assert.equal(lista.find((f) => f.entidade === 'Credibom').estado, 'Validada')
      assert.ok(lista.find((f) => f.entidade === 'Credibom').revista)
      assert.equal(lista.filter((f) => f.estado === 'Por validar').length, 5 + noRegisto)
    },
  )
  await t.test(
    'partilha a descarga entre leitores simultâneos e revalida o ETag no lote seguinte',
    async () => {
      const grupo = () => Promise.all(Array.from({ length: 8 }, () => pedido('/dados/registo.json')))
      const verificarLote = (respostas, cache) => {
        const metricas = respostas.map((r) => ultimo(r).blob)
        assert.equal(metricas.filter((m) => m.partilhadas === 1).length, respostas.length - 1)
        for (const m of metricas) {
          const descarga = !m.partilhadas && !cache
          assert.deepEqual(m, {
            tamanho_bytes: tamanho(),
            limite_bytes: 8 * 1024 * 1024,
            ocupacao_pct: Math.floor((tamanho() * 10000) / (8 * 1024 * 1024)) / 100,
            get_200: Number(descarga),
            cache_304: Number(!m.partilhadas && cache),
            escrita_304: 0,
            partilhadas: Number(!!m.partilhadas),
            gravacoes: 0,
            bytes_lidos: descarga ? tamanho() : 0,
            bytes_escritos: 0,
          })
        }
      }
      // A mudança de armazenamento deve invalidar até uma coincidência de ETag.
      const original = process.env.BLOB_STORE_ID
      process.env.BLOB_STORE_ID = 'store_teste_2'
      try {
        const inicio = leituras()
        const corpos = descargas()
        const respostas = await grupo()
        assert.ok(respostas.every((r) => r.status === 200 && r.html === respostas[0].html))
        verificarLote(respostas, false)
        assert.equal(leituras(), inicio + 1)
        assert.equal(descargas(), corpos + 1)
        const quentes = await grupo()
        assert.ok(quentes.every((r) => r.html === respostas[0].html))
        verificarLote(quentes, true)
        for (const privado of ['store_teste_2', 'registo-v1.sqlite', 'leitura-' + revisao()])
          verificarAusencia(privado)
        assert.equal(leituras(), inicio + 2)
        assert.equal(descargas(), corpos + 1)
        simular('leitura')
        assert.ok((await grupo()).every((r) => r.status === 503))
        assert.equal(leituras(), inicio + 3)
        simular('')
        assert.equal((await pedido('/dados/registo.json')).html, respostas[0].html)
      } finally {
        process.env.BLOB_STORE_ID = original
        simular('')
      }
    },
  )
  await t.test('uma mudança de armazenamento durante a leitura impede a reutilização da versão', async () => {
    const original = process.env.BLOB_STORE_ID
    const pausa = suspenderProximaLeitura()
    const pendente = pedido('/dados/registo.json')
    await pausa.iniciada
    try {
      process.env.BLOB_STORE_ID = 'store_novo'
      pausa.retomar()
      assert.equal((await pendente).status, 503)
      const antes = descargas()
      assert.equal((await pedido('/dados/registo.json')).status, 200)
      assert.equal(descargas(), antes + 1)
    } finally {
      pausa.retomar()
      process.env.BLOB_STORE_ID = original
    }
  })
  await t.test('um pedido após uma retirada externa não reutiliza a leitura já enviada', async () => {
    const db = abrir(':memory:')
    const vazia = Buffer.from(db.serialize())
    db.close()
    const pausa = suspenderProximaLeitura()
    const antiga = pedido('/dados/registo.json')
    await pausa.iniciada
    const repor = substituirExternamente(vazia)
    try {
      const posteriores = Promise.all([pedido('/dados/registo.json'), pedido('/dados/acompanhamento.json')])
      await new Promise((ok) => setImmediate(ok))
      pausa.retomar()
      assert.ok(JSON.parse((await antiga).html).length)
      for (const r of await posteriores) assert.equal(r.html, '[]')
    } finally {
      pausa.retomar()
      repor()
    }
    assert.ok(JSON.parse((await pedido('/dados/registo.json')).html).length)
  })
  await t.test('só pesquisas e exportações com dados dinâmicos consultam o Blob', async () => {
    const mcp = (payload, extra = {}) =>
      app.fetch(
        new Request(origem + '/mcp', {
          method: 'POST',
          headers: { host, 'x-forwarded-proto': 'https', 'content-type': 'application/json', ...extra },
          body: JSON.stringify(payload),
        }),
      )
    const rpc = (method, params = {}) => ({ jsonrpc: '2.0', id: 1, method, params })
    const busca = rpc('tools/call', { name: 'pesquisar_brechas', arguments: { q: 'repsol' } })
    const antes = leituras()
    simular('leitura')
    try {
      for (const ext of ['csv', 'json']) {
        const r = await pedido('/dados/indicadores.' + ext)
        assert.equal(r.status, 200)
        assert.match(r.html, /CNPD/)
        assert.match(r.headers.get('cache-control'), /no-store/)
      }
      assert.equal((await pedido('/dados/invalido.json')).status, 404)
      assert.equal((await pedido('/mcp')).status, 405)
      assert.equal((await pedido('/mcp/grok', null, segredo, 'POST')).status, 404)
      for (const method of ['initialize', 'ping', 'tools/list'])
        assert.ok((await (await mcp(rpc(method))).json()).result)
      const meta = {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientCapabilities': {},
      }
      const atual = await mcp(rpc('server/discover', { _meta: meta }), {
        'Mcp-Method': 'server/discover',
        'MCP-Protocol-Version': '2026-07-28',
      })
      assert.ok((await atual.json()).result.supportedVersions)
      assert.equal((await mcp(busca, { origin: 'https://outro.example.org' })).status, 403)
      const invalida = rpc('tools/call', { name: 'pesquisar_brechas', arguments: { limite: 31 } })
      assert.ok((await (await mcp(invalida)).json()).result.isError)
      assert.equal(leituras(), antes)
      assert.equal((await mcp(busca)).status, 503)
      assert.equal((await pedido('/dados/registo.json')).status, 503)
      assert.equal((await pedido('/api/pesquisa?q=repsol')).status, 503)
    } finally {
      simular('')
    }
    const inicio = leituras()
    const lote = await mcp([busca, { ...busca, id: 2 }, { ...rpc('ping'), id: 3 }])
    const [a, b] = await lote.json()
    assert.ok(a.result.structuredContent.total > 0)
    assert.deepEqual(a.result, b.result)
    assert.equal(leituras(), inicio + 1)
  })
  await t.test('cronologia com fontes, ajuda de risco e cartões do mesmo setor', async () => {
    const id = 'municipio-de-lisboa-2021-07-01'
    const registo = JSON.parse((await pedido('/dados/registo.json')).html)
    const lisboa = registo.find((f) => f.id === id)
    const ficha = await pedido('/brecha/' + id)
    assert.equal(ficha.status, 200)
    const dom = parse(ficha.html)
    assert.ok(querySelector(dom, 'button[popovertarget="ajuda-risco"]'))
    assert.ok(querySelector(dom, '#ajuda-risco[popover]'))
    assert.ok(querySelector(dom, '.ultima-novidade a[href="#cronologia"]'))
    const dias = querySelectorAll(dom, '.cronologia > li')
    const datas = dias.map((d) => querySelector(d, 'time').attributes.datetime)
    assert.equal(datas.length, 6)
    assert.deepEqual(datas, [...new Set(datas)].sort().reverse())
    assert.equal(datas[0], '2026-09-10')
    assert.equal(querySelector(dom, '.ultima-novidade time').attributes.datetime, datas[0])
    for (const dia of dias) assert.match(querySelector(dia, 'a').attributes.href, /^https:\/\//)
    const cartoes = querySelectorAll(dom, '.mesmo-setor > li')
    assert.ok(cartoes.length > 0 && cartoes.length <= 6)
    const entidades = new Set([lisboa.entidade])
    for (const cartao of cartoes) {
      const links = querySelectorAll(cartao, 'a')
      assert.equal(links.length, 1)
      const outro = registo.find((f) => '/brecha/' + f.id === links[0].attributes.href)
      assert.equal(outro.setor, lisboa.setor)
      assert.ok(!entidades.has(outro.entidade))
      entidades.add(outro.entidade)
      assert.ok(querySelector(cartao, '.risk'))
      assert.equal(querySelector(cartao, 'time').attributes.datetime, outro.data)
      assert.ok(querySelectorAll(cartao, '.dados svg').length <= 5)
    }
  })
  await t.test('coimas, ligações legais e modelos em produção só usam a versão pública', async () => {
    const antes = revisao()
    const sancoes = await pedido('/sancoes')
    assert.equal(sancoes.status, 200)
    assert.match(sancoes.html, /CNPD 2021\/1569/)
    assert.match(sancoes.html, /DPC IN-21-4-2/)
    assert.match(sancoes.html, /100 dias de multa/)
    assert.match((await pedido('/estatisticas')).html, /id="coimas"/)
    const docs = JSON.parse((await pedido('/dados/coimas.json')).html)
    assert.equal(docs.length, 3)
    assert.equal(
      docs.filter((f) => f.coima_ambito === 'PT').reduce((n, f) => n + f.coima_eur, 0),
      633700,
    )
    assert.match((await pedido('/dados/coimas.csv')).html, /coima_processo/)
    assert.equal(JSON.parse((await pedido('/dados/registo.json?coima=impugnada')).html).length, 2)
    assert.match((await pedido('/dados/registo.csv?coima=sem-coima')).html, /coima_estado/)
    const desconhecida = JSON.parse((await pedido('/dados/registo.json?coima=desconhecida')).html)[0]
    assert.equal(desconhecida.coima_eur, null)
    for (const f of [...docs, desconhecida]) {
      const res = await pedido('/brecha/' + f.id)
      assert.equal(res.status, 200)
      for (const id of ['coima', 'acoes-legais', 'modelo-cnpd', 'modelo-acesso'])
        assert.ok(res.html.includes('id="' + id + '"'))
      assert.match(res.html, /www.cnpd.pt\/cidadaos\/participacoes\/geral/)
      if (f.coima_processo) assert.ok(res.html.includes(f.coima_processo))
      else assert.match(res.html, /Sem informação no registo/)
    }
    assert.equal(revisao(), antes)
  })
  await t.test(
    'a mesma coima acompanha cada notícia, incluindo listas, perfil, relatório e RSS',
    async () => {
      const ler = async (path) => {
        const r = await pedido(path)
        assert.equal(r.status, 200, path)
        return r.html.replace(/\s+/gu, ' ')
      }
      const ordenadas = JSON.parse(await ler('/dados/registo.json?ordem=coima'))
      assert.deepEqual(
        ordenadas.slice(0, 4).map((f) => f.coima_eur),
        [265000000, 463700, 170000, null],
      )
      const links = await ler('/?coima=com&ordem=coima')
      assert.ok(links.indexOf('265 000 000 €') < links.indexOf('463 700 €'))
      const entidades = await ler('/entidades')
      const rss = await ler('/rss.xml')
      for (const [slug, valor] of [
        ['facebook', '265 000 000 €'],
        ['municipio-de-lisboa', '463 700 €'],
        ['municipio-de-setubal', '170 000 €'],
      ]) {
        const f = ordenadas.find((x) => x.id.startsWith(slug + '-'))
        const individual = await ler('/brecha/' + f.id)
        assert.ok(individual.split('class="story-body"')[0].includes(valor))
        const decisao = await ler('/entidade/' + slug)
        const anual = await ler('/relatorio/' + f.data.slice(0, 4))
        for (const pagina of [links, entidades, rss, anual, decisao]) assert.ok(pagina.includes(valor), slug)
      }
      const semDados = await ler('/brecha/' + ordenadas[3].id)
      assert.match(semDados, /Coima · Sem informação no registo/)
      assert.doesNotMatch(semDados, /Coima · 0 €/u)
    },
  )
  await t.test('estatísticas anuais e métricas restritas à navegação pública em produção', async () => {
    const antes = revisao()
    const anual = JSON.parse((await pedido('/dados/anual.json')).html)
    assert.equal(anual[0].ano, 2020)
    assert.equal(
      anual.reduce((n, r) => n + r.divulgacoes, 0),
      6 + noRegisto,
    )
    assert.match((await pedido('/dados/anual.csv')).html, /incidentes_por_ano_de_ocorrencia/)
    for (const publico of ['/', '/estatisticas', '/sancoes', '/relatorio/2020']) {
      assert.match((await pedido(publico)).html, /<vercel-analytics/, publico)
    }
    for (const privado of [
      '/admin',
      '/admin/entrar',
      '/avisar',
      '/minhas-empresas',
      '/verificar',
      '/?q=privado',
      '/brechas?q=privado',
      '/desconhecida',
    ]) {
      assert.doesNotMatch((await pedido(privado)).html, /<vercel-analytics|src="\/metricas.js"/, privado)
    }
    assert.equal(revisao(), antes)
  })
  await t.test('a caixa usa armazenamento privado e não publica o aviso do leitor', async () => {
    const privado = '/admin/avisos'
    const publico = '/avisar'
    const par = await gerar()
    const msg = 'Comunicação fictícia para testar a persistência privada.'
    assert.equal(
      (await pedido(privado, { acao: 'ativar', publica: par.publica, confirmar: 'sim' })).status,
      303,
    )
    const html = (await pedido(publico)).html
    const marca = html.match(/data-marca="([a-f0-9]{64})"/)?.[1]
    assert.ok(marca)
    assert.ok(!html.includes(par.privada))
    const pacote = await cifrar(par.publica, msg)
    const enviar = (origin) =>
      app.fetch(
        new Request(origem + '/api/aviso', {
          method: 'POST',
          headers: { host, origin, 'x-forwarded-proto': 'https', 'content-type': 'application/json' },
          body: JSON.stringify({ marca, ...pacote }),
        }),
      )
    assert.equal((await enviar('https://example.org')).status, 403)
    const aceite = await enviar(origem)
    assert.equal(aceite.status, 201)
    assert.equal(ultimo(aceite).evento, 'aviso')
    for (const v of [par.publica, marca, pacote.texto, pacote.chave, msg]) verificarAusencia(v)
    const caixa = (await pedido(privado)).html
    assert.ok(caixa.includes(pacote.texto) && !caixa.includes(msg))
    assert.equal(await ler(par.privada, pacote), msg)
    for (const url of ['/', publico, '/dados/registo.json', '/rss.xml']) {
      const html = (await pedido(url)).html
      assert.ok(!html.includes(pacote.texto) && !html.includes(msg))
    }
    assert.equal((await pedido(privado, { acao: 'desativar', marca })).status, 303)
    assert.equal((await enviar(origem)).status, 409)
    assert.equal(JSON.parse((await pedido('/dados/registo.json')).html).length, 6 + noRegisto)
  })
  await t.test(
    'um log por pedido, sem dados pessoais nem interferência entre pedidos em simultâneo',
    async () => {
      const segredoTeste = 'valor-confidencial-teste'
      const inicio = registos.length
      const respostas = await Promise.all([
        pedido('/?q=' + segredoTeste),
        pedido('/brecha/' + segredoTeste),
        pedido('/dados/coimas.json'),
        pedido('/dados/' + segredoTeste),
        pedido('/' + segredoTeste),
        pedido('/admin/avisos', { acao: segredoTeste }),
      ])
      const linhas = respostas.map(ultimo)
      assert.equal(registos.length - inicio, respostas.length)
      assert.equal(new Set(linhas.map((r) => r.pedido)).size, respostas.length)
      for (const [i, r] of linhas.entries()) {
        assert.match(r.pedido, /^[a-f0-9-]{36}$/)
        assert.equal(r.status, respostas[i].status)
        assert.ok(r.duracao_ms >= 0)
      }
      assert.equal(linhas[0].evento, 'pesquisa')
      assert.equal(linhas[0].resultados, 0)
      assert.equal(linhas[1].rota, '/brecha/[id]')
      assert.equal(linhas[1].nivel, 'warning')
      assert.equal(linhas[2].ficheiro, 'coimas.json')
      assert.equal(linhas[2].resultados, 3)
      assert.equal(linhas[5].acao, 'invalida')
      for (const v of [segredoTeste, segredo, cookie.split('=')[1], csrf, '192.0.2.1', 'Correção', url])
        verificarAusencia(v)
      assert.ok(registos.every((r) => r.nivel === r.canal))
      assert.ok(registos.some((r) => r.status === 503 && r.fase === 'leitura'))
      assert.ok(registos.some((r) => r.status === 409 && r.fase === 'escrita'))
      assert.ok(registos.some((r) => r.evento === 'editorial' && r.acao === 'validar' && r.status === 303))
      assert.ok(registos.some((r) => r.evento === 'admin.entrar' && r.status === 303))
      assert.ok(registos.some((r) => r.evento === 'recolha.acesso' && r.status === 401))
    },
  )
  await t.test(
    'um seguimento horário revê a mesma ficha validada na base e mantém o histórico privado',
    async () => {
      const ler = async () => JSON.parse((await pedido('/dados/registo.json')).html)
      const lista = await ler()
      const antes = lista.find((f) => f.entidade === 'Credibom')
      assert.equal(antes.estado, 'Validada')
      const original = globalThis.fetch
      const token = randomUUID()
      const cnpd = ativos.find((f) => f.id === 'F23')
      const fonte = cnpd.url + 'nota-credibom/'
      t.mock.timers.tick(2 * 3600000)
      process.env.CRON_SECRET = token
      try {
        const verificarIA = simularAgente(async (url) => {
          if (url === cnpd.url)
            return new Response('<a href="' + fonte + '">Credibom confirma fuga de dados pessoais</a>')
          if (url === fonte)
            return new Response(
              '<article><h1>Credibom confirma fuga de dados pessoais</h1><time datetime="' +
                new Date().toISOString() +
                '"></time><p>O Credibom confirmou uma fuga de dados pessoais de clientes de ' +
                antes.data +
                '. Os dados expostos incluem nome, email e telefone.</p></article>',
            )
          if (indices.has(url)) return new Response(indices.get(url))
          if (!enderecos.has(url))
            return new Response(
              '<article><p>Texto sem informação nova sobre um incidente de segurança ou empresa.</p></article>',
            )
          if (url.includes('hn.algolia.com')) return Response.json({ hits: [] })
          return new Response(url.includes('haveibeenpwned') ? '[]' : '<rss><channel></channel></rss>')
        }, true)
        const res = await pedido('/api/recolher', null, token)
        verificarIA()
        assert.equal(res.status, 200)
        assert.equal(ultimo(res).ia.modelo, 'openai/gpt-5.4-nano')
        assert.equal(ultimo(res).ia.motivoAlternativa, 'http_503')
        assert.equal(ultimo(res).ia.pedidos, 2)
        assert.ok(!('motivoAlternativa' in JSON.parse(res.html).ia))
        assert.equal(ultimo(res).atualizadas, 1)
        const cnpdLog = dominios(res).find((d) => d.dominio === 'www.cnpd.pt')
        assert.equal(cnpdLog.atualizadas, 1)
        assert.equal(cnpdLog.publicadas, 0)
        assert.equal(cnpdLog.gravacao, 'confirmada')
        assert.equal(ultimo(res).publicadas, 0)
        const atual = await ler()
        assert.equal(atual.length, lista.length)
        const depois = atual.find((f) => f.id === antes.id)
        assert.equal(depois.estado, 'Por validar')
        assert.equal(depois.revista, '')
        assert.ok(depois.dados.includes('Telefone'))
        assert.ok(depois.fontes.includes(fonte))
        assert.equal(depois.data, antes.data)
        const noticia = (await pedido('/brecha/' + antes.id)).html
        assert.match(noticia, /Por validar/)
        assert.doesNotMatch(noticia, /Consultar a versão anterior|Última revisão em/)
        assert.match((await pedido('/admin/' + antes.id)).html, /Consultar a versão anterior/)
        verificarAusencia(token)
        verificarAusencia('nota-credibom')
        const seguimento = {
          acao: 'acompanhar',
          versao: 3,
          fonte: 'https://observador.pt/noticias/complemento-do-incidente/',
          factos: 'Informação adicional documentada sobre o alcance do incidente.',
          conferido: 'sim',
        }
        const rotaFicha = '/admin/' + antes.id
        assert.match((await pedido(rotaFicha)).html, /Completar a recolha/)
        assert.equal((await pedido(rotaFicha, { ...seguimento, csrf: 'invalido' })).status, 403)
        const complemento = await pedido(rotaFicha, seguimento)
        assert.equal(complemento.status, 303)
        assert.equal(ultimo(complemento).acao, 'acompanhar')
        assert.equal((await pedido(rotaFicha, seguimento)).status, 409)
        const corrigida = await pedido('/brecha/' + antes.id)
        assert.match(corrigida.html, /Por validar/)
        assert.ok(corrigida.html.includes(seguimento.factos))
        assert.ok((await pedido(rotaFicha)).html.includes('Consultar a versão anterior'))
        verificarAusencia(seguimento.factos)
      } finally {
        delete process.env.VERCEL_OIDC_TOKEN
        globalThis.fetch = original
        delete process.env.CRON_SECRET
      }
    },
  )
  await t.test('a recolha guarda a marca em falta no Blob e só a inclui no HTML', async (sub) => {
    const db = abrir(':memory:')
    publicarAutomaticamente(db, {
      ...arquivo[0],
      entidade: 'MEO',
      fontes: ['https://www.rtp.pt/noticias/economia/teste-meo_n9999'],
      logotipo: '/logos/ausente.png',
    })
    const repor = substituirExternamente(Buffer.from(db.serialize()))
    db.close()
    const token = randomUUID()
    process.env.CRON_SECRET = token
    let imagens = 0
    sub.mock.method(globalThis, 'fetch', async (url) => {
      if (url.startsWith('https://conteudos.meo.pt/')) {
        imagens++
        return new Response(readFileSync('public/logos/abanca.png'), {
          headers: { 'Content-Type': 'image/png' },
        })
      }
      if (indices.has(url)) return new Response(indices.get(url))
      if (url.includes('hn.algolia.com')) return Response.json({ hits: [] })
      return new Response(url.includes('haveibeenpwned') ? '[]' : '<rss><channel></channel></rss>')
    })
    try {
      const pagina = '/entidade/meo'
      assert.doesNotMatch((await pedido(pagina)).html, /ausente\.png|data:image\/webp/)
      const ronda = await pedido('/api/recolher', null, token)
      assert.equal(ronda.status, 200)
      assert.equal(ultimo(ronda).logotipos.guardadas, 1)
      assert.match((await pedido(pagina)).html, /src="data:image\/webp;base64,UklGR/)
      const json = (await pedido('/dados/registo.json')).html
      assert.ok(JSON.parse(json).some((f) => f.entidade === 'MEO'))
      assert.doesNotMatch(json, /data:image|conteudos\.meo\.pt/)
      assert.equal(imagens, 1)
    } finally {
      delete process.env.CRON_SECRET
      repor()
    }
  })
  await t.test(
    'a substituição da palavra-passe revoga sessões e a falta de configuração bloqueia a edição',
    async () => {
      process.env.BRECHAS_ADMIN_PASSWORD = randomUUID()
      assert.equal((await pedido('/admin')).status, 302)
      assert.equal((await entrar()).status, 401)
      delete process.env.BRECHAS_ADMIN_PASSWORD
      assert.equal((await entrar()).status, 503)
      assert.doesNotMatch((await pedido('/')).html, /Worten|Demonstração de leitura/)
    },
  )
  await t.test(
    'DEV abre uma base separada, mantém a edição e impede recolha, submissão privada, indexação e métricas',
    async () => {
      const db = abrir(':memory:')
      const id = publicarAutomaticamente(db, arquivo[0], undefined, '2026-12-29T00:00:00.000Z')
      prepararDev(Buffer.from(db.serialize()))
      db.close()
      const senha = randomUUID()
      host = 'brechas-pt-git-dev-teste.vercel.app'
      origem = 'https://' + host
      Object.assign(process.env, {
        VERCEL_ENV: 'preview',
        VERCEL_GIT_COMMIT_REF: 'dev',
        VERCEL_BRANCH_URL: host,
        BRECHAS_DEV_EDICAO: 'teste',
        BRECHAS_DEV_BLOB_STORE_ID: 'store_copia',
        BRECHAS_DEV_ADMIN_PASSWORD: senha,
      })
      process.env.BLOB_STORE_ID = 'store_prod'
      assert.equal((await pedido('/')).status, 503)
      delete process.env.BLOB_STORE_ID
      delete process.env.BLOB_READ_WRITE_TOKEN
      delete process.env.CRON_SECRET
      const home = await pedido('/')
      assert.equal(home.status, 200)
      assert.match(home.html, /Alterações isoladas/)
      const rodape = home.html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/)?.[0]
      assert.ok(rodape)
      assert.doesNotMatch(rodape, /Outros registos|brechas\.es|brechasgt\.com|esclusas\.org/)
      for (const destino of ['/avisar', '/verificar', '/admin'])
        assert.ok(rodape.includes('href="' + destino + '"'))
      assert.match(home.html, /<option value="IP ou localização"/)
      assert.doesNotMatch(home.html, /Tipos de dados expostos|id="tipos-de-dados"/)
      assert.match(home.html, /Explorar o registo/)
      assert.doesNotMatch(home.html, /vercel-analytics|Demonstração de leitura/)
      assert.match(home.headers.get('x-robots-tag'), /noindex/)
      assert.match((await pedido('/robots.txt')).html, /Disallow: \/\n/)
      assert.equal((await pedido('/api/aviso', { teste: 'x' })).status, 503)
      assert.equal((await pedido('/api/recolher')).status, 401)
      assert.equal((await pedido('/admin')).status, 302)
      assert.equal((await entrar()).status, 401)
      const acesso = await pedido(login, { nome: 'editor', segredo: senha })
      assert.equal(acesso.status, 303)
      cookie = acesso.headers.get('set-cookie').split(';')[0]
      const painel = await pedido('/admin')
      assert.equal(painel.status, 200)
      csrf = painel.html.match(/name="csrf"\s+value="([a-f0-9]+)"/)?.[1]
      assert.ok(csrf)
      const resp = await pedido('/admin/' + id, { acao: 'validar', versao: '1', conferido: 'sim' })
      assert.equal(resp.status, 303)
      const [f] = JSON.parse((await pedido('/dados/registo.json')).html)
      assert.equal(f.estado, 'Validada')
      assert.equal(f.url, origem + '/brecha/' + id)
      assert.equal(
        (await pedido('/admin/' + id, { acao: 'retirar', versao: '2', motivo: 'Teste local' })).status,
        303,
      )
      assert.equal((await pedido('/dados/registo.json')).html, '[]')
      verificarAusencia(senha)
    },
  )
  await t.test(
    'OAuth Grok exige consentimento em DEV e envia uma decisão assinada para um único destino',
    async (sub) => {
      const anterior = { host, origem, cookie, csrf }
      const ambiente = ['VERCEL_ENV', 'VERCEL_BRANCH_URL', 'BRECHAS_DEV_OAUTH_LINK'].map((k) => [
        k,
        process.env[k],
      ])
      sub.after(() => {
        ;({ host, origem, cookie, csrf } = anterior)
        for (const [k, v] of ambiente) {
          if (v === undefined) delete process.env[k]
          else process.env[k] = v
        }
      })
      host = 'brechas-pt-git-dev-brechas.vercel.app'
      origem = 'https://' + host
      process.env.VERCEL_BRANCH_URL = host
      const emissor = 'https://brechas-mcp-dev.vercel.app'
      const retorno = 'https://grok.com/connectors-oauth-exchange-code/'
      const consentir = '/admin/autorizar-grok'
      const painel = '/admin/grok'
      const state = randomUUID() + '&a=1'
      const cliente = 'brechas-grok-dev'
      const desafio = 'p'.repeat(43)
      const code = 'c'.repeat(43) + '.' + 'h'.repeat(43)
      const iniciar =
        '/oauth/authorize?' +
        new URLSearchParams({
          response_type: 'code',
          client_id: cliente,
          redirect_uri: retorno,
          state,
          resource: emissor + '/mcp',
          scope: 'leads:simulate',
          code_challenge_method: 'S256',
          code_challenge: desafio,
        })
      const chamadas = []
      sub.mock.method(globalThis, 'fetch', async (url, opcoes) => {
        chamadas.push({ url, ...opcoes })
        return Response.json({ code })
      })

      delete process.env.BRECHAS_DEV_OAUTH_LINK
      assert.equal((await pedido(iniciar)).status, 404)
      const manual = await pedido(painel)
      assert.match(manual.html, /Criar chave de simulação/)
      assert.doesNotMatch(manual.html, /revogar-oauth/)
      assert.equal((await pedido(painel, { acao: 'revogar-oauth' })).status, 404)
      process.env.BRECHAS_DEV_OAUTH_LINK = 'a'.repeat(64)
      process.env.VERCEL_ENV = 'production'
      for (const caminho of [iniciar, consentir, '/admin/grok-teste'])
        assert.equal((await pedido(caminho)).status, 404)
      process.env.VERCEL_ENV = 'preview'
      const config = await pedido(painel)
      for (const valor of [
        emissor + '/mcp',
        emissor + '/oauth/authorize',
        emissor + '/oauth/token',
        'revogar-oauth',
      ])
        assert.ok(config.html.includes(valor))
      assert.ok(!config.html.includes(process.env.BRECHAS_DEV_OAUTH_LINK))
      const vista = '/admin/grok-teste'
      const destino = emissor + '/interno/consulta-teste'
      assert.ok(config.html.includes('href="' + vista + '"'))
      assert.ok(!config.headers.get('content-security-policy').includes(destino))
      assert.ok((await pedido('/admin/pistas')).html.includes('href="' + vista + '"'))
      const antes = revisao()
      const consulta = await pedido(vista)
      assert.equal(consulta.status, 200)
      assert.equal(consulta.headers.get('cache-control'), 'private, no-store')
      assert.equal(consulta.headers.get('referrer-policy'), 'strict-origin')
      assert.ok(
        consulta.headers
          .get('content-security-policy')
          .includes("form-action 'self' " + destino + '; frame-src ' + destino),
      )
      assert.ok(consulta.html.includes('action="' + destino + '"'))
      assert.match(consulta.html, /<iframe[^>]+sandbox="allow-popups allow-popups-to-escape-sandbox"/)
      const bilhete = consulta.html.match(/name="bilhete"\s+value="([\w.-]+)"/)?.[1]
      assert.ok(bilhete && !consulta.html.includes(process.env.BRECHAS_DEV_OAUTH_LINK))
      verificarAusencia(bilhete)
      assert.equal((await pedido(vista, {})).status, 405)
      assert.equal(antes, revisao())
      assert.equal(chamadas.length, 0)

      cookie = csrf = ''
      assert.equal((await pedido(vista)).headers.get('location'), login + '?teste=1')
      const invalido = await pedido(iniciar.replace('S256', 'plain'))
      assert.equal(invalido.status, 400)
      assert.equal(invalido.headers.get('set-cookie'), null)
      const entrada = await pedido(iniciar)
      assert.equal(entrada.status, 200)
      assert.equal(entrada.headers.get('referrer-policy'), 'no-referrer')
      assert.ok(entrada.html.includes('href="' + consentir + '"'))
      const cabecalho = entrada.headers.get('set-cookie')
      for (const atributo of [
        'bpt_grok_pedido=',
        'Path=/admin',
        'Secure',
        'HttpOnly',
        'SameSite=Strict',
        'Max-Age=600',
      ])
        assert.ok(cabecalho.includes(atributo))
      cookie = cabecalho.split(';')[0]
      const acesso = login + '?oauth=1'
      assert.equal((await pedido(consentir)).headers.get('location'), acesso)
      const sessao = await pedido(acesso, { nome: 'editor', segredo: process.env.BRECHAS_DEV_ADMIN_PASSWORD })
      assert.equal(sessao.status, 303)
      assert.equal(sessao.headers.get('location'), consentir)
      cookie += '; ' + sessao.headers.get('set-cookie').split(';')[0]
      const base = revisao()
      const pagina = await pedido(consentir)
      assert.equal(pagina.status, 200)
      assert.match(pagina.html, /leads:simulate/)
      csrf = pagina.html.match(/name="csrf"\s+value="([a-f0-9]+)"/)?.[1]
      const id = pagina.html.match(/name="id"\s+value="([\w-]{43})"/)?.[1]
      assert.ok(id && csrf)
      const autorizar = { id, acao: 'autorizar' }
      assert.equal((await pedido(consentir, { ...autorizar, csrf: 'errado' })).status, 403)
      assert.equal((await pedido(consentir, { ...autorizar, id: 'outro' })).status, 400)
      assert.equal(chamadas.length, 0)
      const validarRetorno = (res, campos) => {
        assert.equal(res.status, 303)
        assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
        assert.match(res.headers.get('set-cookie'), /bpt_grok_pedido=.*1970/)
        const destino = new URL(res.headers.get('location'))
        assert.deepEqual(Object.fromEntries(destino.searchParams), { state, iss: emissor, ...campos })
        destino.search = ''
        assert.equal(destino.href, retorno)
      }
      validarRetorno(await pedido(consentir, autorizar), { code })
      assert.equal(chamadas.length, 1)

      cookie = anterior.cookie
      csrf = anterior.csrf
      assert.equal((await pedido(consentir, autorizar)).status, 400)
      const novo = (await pedido(iniciar)).headers.get('set-cookie').split(';')[0]
      cookie += '; ' + novo
      const novoId = (await pedido(consentir)).html.match(/name="id"\s+value="([\w-]{43})"/)?.[1]
      assert.ok(novoId && novoId !== id)
      assert.equal((await pedido(consentir, autorizar)).status, 400)
      validarRetorno(await pedido(consentir, { id: novoId, acao: 'recusar' }), { error: 'access_denied' })
      cookie = anterior.cookie
      assert.equal((await pedido(painel, { acao: 'revogar-oauth', csrf: 'errado' })).status, 403)
      assert.equal(chamadas.length, 1)
      assert.equal((await pedido(painel, { acao: 'revogar-oauth' })).status, 303)
      assert.equal(revisao(), base)

      // Verificar fora do mock para que o tratamento de erros da aplicação não esconda falhas.
      assert.equal(chamadas.length, 2)
      for (const [i, r] of chamadas.entries()) {
        assert.equal(r.url, emissor + '/interno/decisao')
        assert.equal(r.method, 'POST')
        assert.equal(r.redirect, 'error')
        const assinatura = createHmac('sha256', process.env.BRECHAS_DEV_OAUTH_LINK)
          .update('decisao:' + r.body)
          .digest('base64url')
        assert.deepEqual(Object.fromEntries(new Headers(r.headers)), {
          'content-type': 'application/json',
          'x-decisao-grok': assinatura,
        })
        const { nonce, ...campos } = JSON.parse(r.body)
        assert.match(nonce, /^[a-f0-9]{32}$/)
        assert.deepEqual(
          campos,
          i === 0
            ? { operacao: 'autorizar', instante: Date.now(), cliente, desafio }
            : { operacao: 'revogar', instante: Date.now() },
        )
        verificarAusencia(assinatura)
      }
      const escrever = iniciar
        .replace('leads%3Asimulate', 'leads%3Asubmit')
        .replace('%2Fmcp&', '%2Fmcp%2Fpistas&')
      const inicioFila = await pedido(escrever)
      assert.equal(inicioFila.status, 200)
      cookie = anterior.cookie + '; ' + inicioFila.headers.get('set-cookie').split(';')[0]
      const aprovar = await pedido(consentir)
      assert.match(aprovar.html, /Autorizar pistas em DEV/)
      assert.match(aprovar.html, /leads:submit/)
      const idFila = aprovar.html.match(/name="id"\s+value="([\w-]{43})"/)?.[1]
      assert.ok(idFila)
      assert.equal((await pedido(consentir, { id: idFila, acao: 'autorizar' })).status, 400)
      validarRetorno(await pedido(consentir, { id: idFila, acao: 'autorizar-pistas' }), { code })
      assert.equal(chamadas.length, 3)
      assert.equal(JSON.parse(chamadas[2].body).escrita, true)
      const testar = iniciar.replace('leads%3Asimulate', 'leads%3Atest').replace('%2Fmcp&', '%2Fmcp%2Fteste&')
      const inicioTeste = await pedido(testar)
      assert.equal(inicioTeste.status, 200)
      assert.match(inicioTeste.html, /Ligar o Grok à base de teste/)
      cookie = anterior.cookie + '; ' + inicioTeste.headers.get('set-cookie').split(';')[0]
      const consentirTeste = await pedido(consentir)
      assert.match(consentirTeste.html, /Autorizar base de teste/)
      assert.match(consentirTeste.html, /leads:test/)
      const idTeste = consentirTeste.html.match(/name="id"\s+value="([\w-]{43})"/)?.[1]
      assert.ok(idTeste)
      for (const acao of ['autorizar', 'autorizar-pistas'])
        assert.equal((await pedido(consentir, { id: idTeste, acao })).status, 400)
      validarRetorno(await pedido(consentir, { id: idTeste, acao: 'autorizar-teste' }), { code })
      assert.equal(chamadas.length, 4)
      assert.equal(JSON.parse(chamadas[3].body).teste, true)
      assert.equal(JSON.parse(chamadas[3].body).escrita, undefined)
      const opcoes = new URL(iniciar, origem)
      opcoes.searchParams.delete('resource')
      opcoes.searchParams.set('scope', 'leads:simulate leads:test')
      for (const acao of ['escolher-simulacao', 'escolher-teste']) {
        const inicioEscolha = await pedido(opcoes.pathname + opcoes.search)
        assert.equal(inicioEscolha.status, 200)
        assert.match(inicioEscolha.html, /Escolher a ligação ao Grok/)
        cookie = anterior.cookie + '; ' + inicioEscolha.headers.get('set-cookie').split(';')[0]
        const escolha = await pedido(consentir)
        assert.match(escolha.html, /Autorizar simulação/)
        assert.match(escolha.html, /Autorizar base de teste/)
        assert.doesNotMatch(escolha.html, /autorizar-pistas|leads:submit/)
        const idEscolha = escolha.html.match(/name="id"\s+value="([\w-]{43})"/)?.[1]
        assert.ok(idEscolha)
        for (const invalida of ['autorizar', 'autorizar-pistas', 'autorizar-teste'])
          assert.equal((await pedido(consentir, { id: idEscolha, acao: invalida })).status, 400)
        validarRetorno(await pedido(consentir, { id: idEscolha, acao }), { code })
        const decisao = JSON.parse(chamadas.at(-1).body)
        assert.equal(decisao.escrita, undefined)
        assert.equal(decisao.teste, acao === 'escolher-teste' ? true : undefined)
      }
      assert.equal(chamadas.length, 6)
      assert.match(config.html, /grok-teste/)
      assert.ok(config.html.includes(emissor + '/mcp/teste'))
      assert.match(config.html, /grok-tarefa/)
      assert.ok(config.html.includes(emissor + '/mcp/pistas'))
      for (const v of [
        process.env.BRECHAS_DEV_OAUTH_LINK,
        state,
        code,
        desafio,
        id,
        novoId,
        novo.split('=')[1],
      ])
        verificarAusencia(v)
    },
  )
  await t.test('MCP Grok só recebe pistas privadas no Preview DEV e nunca publica', async (sub) => {
    let chamadas = 0
    sub.mock.method(globalThis, 'fetch', async () => {
      chamadas++
      throw Error('A entrega de pistas não deve aceder à rede.')
    })
    const painel = '/admin/grok'
    const rota = '/mcp/grok'
    const nome = 'submeter_pistas_grok'
    const rpc = (method, params = {}) => ({ jsonrpc: '2.0', id: 1, method, params })
    const lista = rpc('tools/list')
    const chamar = (dados, chave, extra = {}, caminho = rota) =>
      app.fetch(
        new Request(origem + caminho, {
          method: 'POST',
          headers: {
            host,
            'x-forwarded-proto': 'https',
            'content-type': 'application/json',
            ...(chave && { authorization: 'Bearer ' + chave }),
            ...extra,
          },
          body: JSON.stringify(dados),
        }),
      )
    async function criarChave(acao) {
      const r = await pedido(painel, { acao })
      assert.equal(r.status, 200)
      assert.match(r.headers.get('cache-control'), /private, no-store/)
      const chave = r.html.match(/bpt_dev_[a-zA-Z0-9_-]{43}/)?.[0]
      assert.ok(chave)
      assert.ok(!(await pedido(painel)).html.includes(chave))
      return chave
    }
    const antes = leituras()
    assert.equal((await chamar(lista)).status, 401)
    assert.equal((await chamar(lista, segredo)).status, 401)
    assert.equal((await chamar(lista, null, { cookie })).status, 401)
    assert.equal((await chamar(lista, null, {}, rota + '?token=x')).status, 403)
    assert.equal((await chamar(lista, null, { origin: 'https://example.org' })).status, 403)
    assert.equal(leituras(), antes)
    assert.equal((await pedido(painel, { csrf: 'errado', acao: 'escrever' })).status, 403)
    assert.match((await pedido('/admin/pistas')).html, /href="\/admin\/grok"/)
    const teste = await criarChave('simular')
    const inicio = await chamar(rpc('initialize', { protocolVersion: '2025-11-25' }), teste)
    assert.equal((await inicio.json()).result.protocolVersion, '2025-11-25')
    assert.equal((await chamar({ jsonrpc: '2.0', method: 'notifications/initialized' }, teste)).status, 202)
    const ferramentas = (await (await chamar(lista, null, { 'x-api-key': teste })).json()).result.tools
    assert.deepEqual(
      ferramentas.map((f) => f.name),
      [nome],
    )
    assert.equal(ferramentas[0].inputSchema.properties.dry_run.default, true)
    assert.equal((await chamar(lista, teste, { 'x-api-key': teste })).status, 401)
    assert.equal((await chamar([lista], teste)).status, 400)
    assert.equal((await chamar(lista, teste, { 'content-type': 'text/plain' })).status, 415)
    assert.equal((await chamar('x'.repeat(65536), teste)).status, 413)
    const atual = '2026-07-28'
    const _meta = {
      'io.modelcontextprotocol/protocolVersion': atual,
      'io.modelcontextprotocol/clientCapabilities': {},
    }
    const descoberta = await chamar(rpc('server/discover', { _meta }), teste, {
      'MCP-Protocol-Version': atual,
      'Mcp-Method': 'server/discover',
    })
    assert.equal((await descoberta.json()).result.cacheScope, undefined)
    const titulo = 'Possível incidente de teste em Portugal'
    const url = 'https://x.com/Exemplo/status/1900000000000000123'
    const lead = {
      title: titulo,
      country: 'PT',
      publication_date: new Date().toISOString().slice(0, 10),
      sources: [{ url }],
      requires_editorial_validation: true,
    }
    const dados = { source: 'grok', status: 'success', total_leads: 1, leads: [lead] }
    const enviar = (args) => rpc('tools/call', { name: nome, arguments: args })
    const escrita = enviar({ ...dados, dry_run: false })
    const base = revisao()
    const publica = await chamar(escrita, null, {}, '/mcp')
    assert.equal((await publica.json()).error.code, -32602)
    assert.equal(
      (await (await chamar(rpc('tools/call', { name: 'pesquisar_brechas' }), teste)).json()).error.code,
      -32602,
    )
    const vazio = enviar({ source: 'grok', status: 'no_results', total_leads: 0, leads: [], dry_run: true })
    assert.equal((await (await chamar(vazio, teste)).json()).result.structuredContent.inserted, 0)
    const simulado = await chamar(enviar(dados), teste)
    assert.deepEqual((await simulado.json()).result.structuredContent, {
      environment: 'dev',
      dry_run: true,
      received: 1,
      inserted: 0,
      duplicates: 0,
      unique_in_batch: 1,
    })
    assert.equal(ultimo(simulado).grok.estado, 'simulacao')
    assert.equal((await (await chamar(escrita, teste)).json()).result.isError, true)
    assert.equal(revisao(), base)
    const chave = await criarChave('escrever')
    assert.equal((await chamar(escrita, teste)).status, 401)
    const inicial = revisao()
    const misto = enviar({
      ...dados,
      dry_run: false,
      total_leads: 2,
      leads: [lead, { ...lead, country: 'ES' }],
    })
    assert.equal((await (await chamar(misto, chave)).json()).result.isError, true)
    try {
      for (const [causa, status] of [
        ['leitura', 503],
        ['concorrencia', 409],
        ['escrita', 503],
      ]) {
        simular(causa)
        const r = await chamar(escrita, chave)
        assert.equal(r.status, status)
        assert.equal(ultimo(r).grok, undefined)
      }
    } finally {
      simular('')
    }
    assert.equal(revisao(), inicial)
    assert.ok(!(await pedido('/admin/pistas')).html.includes(titulo))
    simular('resposta-perdida')
    const feita = await chamar(escrita, chave)
    simular('')
    assert.equal((await feita.json()).result.structuredContent.inserted, 1)
    assert.equal(ultimo(feita).evento, 'mcp.grok')
    assert.deepEqual(ultimo(feita).grok, { estado: 'concluida', recebidas: 1, inseridas: 1, repetidas: 0 })
    const ensaio = await chamar(enviar(dados), chave)
    assert.equal((await ensaio.json()).result.structuredContent.duplicates, 0)
    const repetida = await chamar(escrita, chave)
    assert.equal((await repetida.json()).result.structuredContent.duplicates, 1)
    assert.equal(revisao(), inicial + 1)
    const fila = await pedido('/admin/pistas')
    assert.ok(fila.html.includes(titulo))
    assert.ok(fila.html.includes('https://x.com/i/status/1900000000000000123'))
    assert.equal((await pedido('/dados/registo.json')).html, '[]')
    const id = fila.html.match(/name="id"\s+value="(pt-[0-9a-f]+)"/)?.[1]
    assert.ok(id)
    assert.equal((await pedido('/admin/pistas', { acao: 'arquivar', id })).status, 303)
    assert.equal((await (await chamar(escrita, chave)).json()).result.structuredContent.duplicates, 1)
    assert.ok(!(await pedido('/admin/pistas')).html.includes(titulo))
    assert.equal((await pedido(painel, { acao: 'revogar' })).status, 303)
    assert.equal((await chamar(lista, chave)).status, 401)
    const expirada = await criarChave('simular')
    t.mock.timers.tick(60_000)
    for (let i = 0; i < 8; i++) assert.equal((await chamar(lista, chave)).status, 401)
    const antesLimite = leituras()
    assert.equal((await chamar(lista, chave)).status, 429)
    assert.equal(leituras(), antesLimite)
    t.mock.timers.tick(86400000)
    assert.equal((await chamar(lista, expirada)).status, 401)
    for (const valor of [teste, chave, expirada, titulo, url, '1900000000000000123']) verificarAusencia(valor)
    assert.equal(chamadas, 0)
  })
  await t.test(
    'A ponte OIDC insere só pistas de DEV, confirma o Blob, limita e elimina repetições',
    async (sub) => {
      const antes = { ...process.env }
      const anterior = { host, origem, cookie, csrf }
      sub.after(() => {
        process.env = antes
        ;({ host, origem, cookie, csrf } = anterior)
        simular('')
      })
      const { enviarPistas, receberPistas } = await import('../scripts/grok-dev/pistas.ts')
      const chave = 's'.repeat(64)
      const identidade = () =>
        'teste.' +
        Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url') +
        '.local'
      let oidc = identidade()
      host = 'brechas-pt-git-dev-brechas.vercel.app'
      origem = 'https://' + host
      Object.assign(process.env, {
        VERCEL_BRANCH_URL: host,
        BRECHAS_DEV_OAUTH_LINK: chave,
        VERCEL_OIDC_TOKEN: oidc,
      })
      cookie = csrf = ''
      const acesso = await pedido(login, { nome: 'editor', segredo: process.env.BRECHAS_DEV_ADMIN_PASSWORD })
      assert.equal(acesso.status, 303)
      cookie = acesso.headers.get('set-cookie').split(';')[0]
      const path = '/api/grok-pistas'
      const enviar = (body, headers = {}) =>
        app.fetch(
          new Request(origem + path, {
            method: 'POST',
            headers: { host, 'x-forwarded-proto': 'https', 'content-type': 'application/json', ...headers },
            body,
          }),
        )
      const leiturasAntes = leituras()
      assert.equal((await enviar('{}')).status, 403)
      process.env.VERCEL_ENV = 'production'
      assert.equal((await enviar('{}')).status, 404)
      process.env.VERCEL_ENV = 'preview'
      assert.equal(leituras(), leiturasAntes)
      const chamadas = []
      const pesquisa = []
      const referencia = 'https://www.cnpd.pt/comunicacao-publica/noticias/nota-triagem/'
      const fonte = ativos.find((f) => f.id === 'F23')
      sub.mock.method(globalThis, 'fetch', async (url, op) => {
        if (url !== origem + path) {
          pesquisa.push(url)
          if (url === urlIndice(fonte))
            return new Response('<a href="' + referencia + '">Exemplo confirma fuga de dados pessoais</a>')
          if (url === referencia)
            return new Response(
              '<article><h1>Exemplo confirma fuga de dados pessoais</h1><time datetime="' +
                new Date().toISOString().slice(0, 10) +
                '"></time><p>A empresa portuguesa Exemplo confirmou uma fuga de dados pessoais em Portugal. Os dados expostos incluem email e telefone.</p></article>',
            )
          return new Response(indices.get(url) || '<rss><channel></channel></rss>')
        }
        assert.equal(url, origem + path)
        assert.equal(op.redirect, 'error')
        assert.equal(op.headers['x-vercel-trusted-oidc-idp-token'], oidc)
        assert.equal(op.headers.authorization, undefined)
        chamadas.push(op)
        return enviar(op.body, op.headers)
      })
      const inicial = revisao()
      assert.equal(await enviarPistas(chave), 'pronta')
      assert.equal(revisao(), inicial)
      assert.equal((await enviar(chamadas[0].body + ' ', chamadas[0].headers)).status, 403)
      const titulo = 'Exemplo em Portugal · pista privada para confirmar'
      const base = {
        country: 'PT',
        title: titulo,
        publication_date: new Date().toISOString().slice(0, 10),
        requires_editorial_validation: true,
        summary: 'Campo opcional confidencial de teste',
      }
      const lead = (i) => ({
        ...base,
        sources: [{ url: 'https://x.com/CanalFicticio/status/1800000000000000' + i }],
      })
      const ferramentas = []
      const chamar = async (leads, dry_run = false) => {
        const args = {
          source: 'grok',
          status: leads.length ? 'success' : 'no_results',
          total_leads: leads.length,
          leads,
          dry_run,
        }
        const request = new Request('https://brechas-mcp-dev.vercel.app/mcp/pistas', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name: 'submeter_pistas_grok', arguments: args },
          }),
        })
        const r = await receberPistas(request, chave, (m) => ferramentas.push(m))
        return (await r.json()).result
      }
      assert.equal((await chamar([lead(1)], true)).structuredContent.inserted, 0)
      assert.equal((await chamar([])).structuredContent.inserted, 0)
      assert.equal((await chamar([{ ...lead(1), country: 'ES' }])).isError, true)
      assert.equal(chamadas.length, 1)
      for (const causa of ['leitura', 'concorrencia', 'escrita']) {
        simular(causa)
        assert.equal((await chamar([lead(1)])).isError, true)
      }
      simular('')
      assert.equal(revisao(), inicial)
      const ok = await chamar([lead(1), lead(1)])
      assert.deepEqual(ok.structuredContent, {
        environment: 'dev',
        dry_run: false,
        received: 2,
        inserted: 1,
        duplicates: 1,
        unique_in_batch: 1,
      })
      assert.equal((await chamar([lead(1)])).structuredContent.duplicates, 1)
      assert.equal(revisao(), inicial + 1)
      const html = (await pedido('/admin/pistas')).html
      assert.match(html, /Grok · DEV/)
      assert.ok(html.includes(titulo))
      assert.ok(!html.includes(base.summary))
      const b = chamadas.at(-1)
      assert.ok(!b.body.includes(base.summary) && !b.body.includes('CanalFicticio'))
      assert.equal((await pedido('/dados/registo.json')).html, '[]')
      assert.match(html, /Verificar pistas do Grok/)
      csrf = html.match(/name="csrf"\s+value="([a-f0-9]+)"/)?.[1]
      assert.ok(csrf)
      assert.equal((await pedido('/admin/pistas', { acao: 'rever-grok', csrf: 'invalido' })).status, 403)
      assert.equal(pesquisa.length, 0)
      const feita = await pedido('/admin/pistas', { acao: 'rever-grok' })
      assert.equal(feita.status, 303)
      assert.equal(feita.headers.get('location'), '/admin/pistas?grok=revistas#grok')
      assert.equal(pesquisa.filter((u) => u === referencia).length, 1)
      assert.ok(!pesquisa.some((u) => /x\.com|grok|ai-gateway|mcp/.test(u)))
      assert.deepEqual(ultimo(feita).verificacaoGrok, { pesquisadas: 1, comEvidencia: 1, porRever: 0 })
      const relida = await pedido('/admin/pistas')
      assert.ok(relida.html.includes(referencia))
      assert.match(relida.html, /encontrada evidência oficial/)
      assert.equal((await pedido('/dados/registo.json')).html, '[]')
      assert.equal((await chamar([lead(1)])).structuredContent.duplicates, 1)
      assert.ok((await pedido('/admin/pistas')).html.includes(referencia))
      for (let i = 0; i < 8; i++) {
        const lote = Array.from({ length: 5 }, (_, k) => lead(i * 5 + k + 2))
        assert.equal((await chamar(lote)).structuredContent.inserted, 5)
      }
      const antesLimite = revisao()
      assert.equal((await chamar([42, 43, 44, 45, 46].map(lead))).isError, true)
      assert.equal(ferramentas.at(-1).estado, 'limite')
      assert.equal(revisao(), antesLimite)
      assert.equal((await chamar([42, 43, 44, 45].map(lead))).structuredContent.inserted, 4)
      t.mock.timers.tick(86400000)
      assert.equal((await enviar(b.body, b.headers)).status, 403)
      verificarAusencia(oidc)
      // No dia seguinte a função recebe uma identidade nova da plataforma.
      oidc = identidade()
      process.env.VERCEL_OIDC_TOKEN = oidc
      assert.equal((await chamar([lead(46)])).structuredContent.inserted, 1)
      for (const valor of [chave, oidc, titulo, base.summary, b.headers['x-pistas-grok']])
        verificarAusencia(valor)
    },
  )
})
