import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { abrir } from '../src/server/db.ts'
import { definirConta } from '../src/server/auth.ts'
import { amostra } from '../scripts/amostra.ts'

test('HTTP em produção com base temporária', async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'brechas-teste-'))
  process.env.BRECHAS_DB = join(pasta, 'teste.sqlite')
  process.env.ASTRO_NODE_AUTOSTART = 'disabled'
  delete process.env.BRECHAS_ORIGIN
  const conta = abrir(process.env.BRECHAS_DB)
  const segredo = randomUUID()
  await definirConta(conta, 'editor', segredo)
  conta.close()

  const { handler } = await import(pathToFileURL(resolve('dist/server/entry.mjs')).href)
  const servidor = createServer(handler)
  t.after(async () => {
    await new Promise<void>((res) => servidor.close(() => res()))
    rmSync(pasta, { recursive: true, force: true })
  })
  servidor.listen(0, '127.0.0.1')
  await once(servidor, 'listening')
  const morada = servidor.address()
  assert.ok(morada && typeof morada !== 'string')
  const origem = 'http://127.0.0.1:' + morada.port
  let cookie = '',
    csrf = ''
  const get = (path: string, privado = false) =>
    fetch(origem + path, { headers: privado ? { cookie } : {}, redirect: 'manual' })
  const post = (path: string, dados: Record<string, string>, origin = origem) =>
    fetch(origem + path, {
      method: 'POST',
      headers: { cookie, origin },
      body: new URLSearchParams({ csrf, ...dados }),
      redirect: 'manual',
    })
  const login = '/admin/entrar'
  const nova = '/admin/nova'
  const f = amostra[0]
  const campos = {
    ...f,
    titulo: 'Aviso de Évora',
    data: '2022-10-12',
    marcos: '2022-10-13 | ' + f.fontes[0] + ' | A entidade publicou um esclarecimento.',
    destaques: 'extraíram dados de clientes',
    dados: f.dados.join(', '),
    fontes: f.fontes.join('\n'),
  }
  let admin = '',
    publica = ''
  const agir = (v: number, acao: string, outros: Record<string, string> = {}) =>
    post(admin, { versao: String(v), acao, ...outros })

  const mcp = (json: object, origin = origem) =>
    fetch(origem + '/mcp', {
      method: 'POST',
      headers: { origin, 'Content-type': 'application/json' },
      body: JSON.stringify(json),
    })
  const verificarCanais = async (visivel: boolean) => {
    for (const url of [
      '/dados/registo.csv',
      '/dados/registo.json',
      '/api/pesquisa?q=evora',
      '/rss.xml',
      '/sitemap.xml',
      '/entidades',
      '/minhas-empresas',
    ]) {
      const r = await get(url)
      assert.equal(r.status, 200, url)
      const texto = await r.text()
      assert.equal(texto.includes(publica), visivel, url)
      assert.doesNotMatch(texto, /Observação confidencial|Atualização do aviso|Histórico editorial|Rascunho/)
    }
    const resultado = await mcp({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'pesquisar_brechas', arguments: { q: 'evora' } },
    })
    assert.equal(resultado.status, 200)
    const texto = await resultado.text()
    assert.equal(texto.includes(publica), visivel)
    assert.doesNotMatch(texto, /Observação confidencial|Atualização do aviso/)
  }
  await t.test('os indicadores, dados e ferramentas públicas estão acessíveis', async () => {
    for (const url of [
      '/estatisticas',
      '/prazos',
      '/fornecedores',
      '/conectar',
      '/certificacoes',
      '/minhas-empresas',
      '/guias',
      '/guias/iban',
      '/cve',
      '/sancoes',
      '/avisar',
      '/manifesto',
      '/aviso-legal',
      '/robots.txt',
      '/dados/indicadores.csv',
    ]) {
      assert.equal((await get(url)).status, 200, url)
    }
    const linhas = await (await get('/dados/indicadores.json')).json()
    assert.equal(linhas.length, 15)
    assert.equal(linhas[5].valor, 472)
    assert.equal(linhas[14].valor, 2758)
    assert.equal((await get('/dados/interno.json')).status, 404)
    assert.equal((await get('/admin/avisos')).status, 302)
    assert.equal(
      (await mcp({ jsonrpc: '2.0', id: 7, method: 'initialize' }, 'https://example.org')).status,
      403,
    )
    const dados = await (await mcp({ jsonrpc: '2.0', id: 7, method: 'tools/list' })).json()
    assert.equal(dados.result.tools[0].name, 'pesquisar_brechas')
    assert.equal((await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202)
  })
  await t.test('só há páginas em português e as ligações antigas mantêm as pesquisas', async () => {
    const home = await (await get('/')).text()
    assert.match(home, /lang="pt-PT"/)
    assert.doesNotMatch(home, /hreflang|Idiomas do registo|Español|Català|href="\/(es|ca)"/)
    assert.doesNotMatch(await (await get('/sitemap.xml')).text(), /\/(es|ca)\/?<\/loc>/)
    for (const caminho of ['/es', '/ca', '/ca/', '/es/']) {
      const consulta = '?ano=2021&q=Lisboa'
      const resposta = await get(caminho + consulta)
      assert.equal(resposta.status, 301, caminho)
      assert.equal(resposta.headers.get('location'), '/' + consulta)
    }
  })
  await t.test('as páginas públicas não pedem dados para verificar a exposição', async () => {
    for (const url of ['/', '/criterios', '/entidades', '/verificar']) {
      const r = await get(url)
      assert.equal(r.status, 200)
      const html = await r.text()
      assert.match(html, /lang="pt-PT"/)
      if (url === '/verificar') {
        assert.match(html, /https:\/\/haveibeenpwned.com\//)
        assert.doesNotMatch(html, /<input/)
      }
    }
  })
  await t.test('o painel exige autenticação, origem válida e proteção CSRF', async () => {
    assert.equal((await get('/admin')).headers.get('location'), login)
    assert.equal((await post(nova, {})).status, 401)
    assert.equal((await post(login, { nome: 'editor', segredo }, 'https://example.org')).status, 403)
    assert.equal((await post(login, { nome: 'editor', segredo: randomUUID() })).status, 401)
    const result = await post(login, { nome: 'editor', segredo })
    assert.equal(result.status, 303)
    const header = result.headers.get('set-cookie')!
    assert.match(header, /HttpOnly/i)
    assert.match(header, /SameSite=Strict/i)
    cookie = header.split(';')[0]
    assert.equal((await post(nova, { acao: 'guardar', ...campos })).status, 403)
    const painel = await get('/admin', true)
    assert.match(painel.headers.get('cache-control')!, /no-store/)
    csrf = (await painel.text()).match(/name="csrf"\s+value="([a-f0-9]+)"/)?.[1] || ''
    assert.ok(csrf)
  })
  await t.test('rascunho, revisão, rejeição com motivo e correção ficam privados', async () => {
    const r = await post(nova, { acao: 'guardar', ...campos })
    assert.equal(r.status, 303)
    admin = r.headers.get('location')!
    assert.match(admin, /^\/admin\/dominios-pt-/)
    publica = admin.replace('/admin/', '/brecha/')
    assert.equal((await get(publica)).status, 404)
    assert.equal((await agir(1, 'publicar')).status, 422)
    assert.equal((await agir(1, 'rever')).status, 303)
    assert.equal((await agir(1, 'rever')).status, 409)
    assert.equal((await agir(2, 'aprovar')).status, 422)
    assert.equal((await agir(2, 'rejeitar')).status, 422)
    assert.equal((await agir(2, 'rejeitar', { motivo: 'Observação confidencial' })).status, 303)
    assert.match(await (await get(admin, true)).text(), /Observação confidencial/)
    assert.equal((await agir(3, 'guardar', { ...campos, titulo: 'Comunicado de Évora' })).status, 303)
    assert.equal((await agir(4, 'rever')).status, 303)
    assert.equal((await agir(5, 'aprovar', { conferido: 'sim' })).status, 303)
    assert.equal((await get(publica)).status, 404)
    assert.doesNotMatch(await (await get('/')).text(), /Comunicado de Évora/)
  })
  await t.test('publicação, recomendações, canal oficial e pesquisa sem notas internas', async () => {
    assert.equal((await agir(6, 'publicar')).status, 303)
    const pagina = await get(publica)
    assert.equal(pagina.status, 200)
    const html = await pagina.text()
    assert.match(html, /Comunicado de Évora/)
    assert.match(html, /<strong [^>]*data-destaque[^>]*>extraíram dados de clientes<\/strong>/)
    assert.match(html, /href="#cronologia"/)
    assert.match(html, /A entidade publicou um esclarecimento\./)
    assert.match(html, /popovertarget="ajuda-risco"/)
    assert.match(html, /Quando esperar resposta/)
    assert.match(html, /apresentar queixa à CNPD/)
    assert.match(html, /id="modelo-acesso"/)
    const tema = await (await get('/empresas/2022')).text()
    assert.match(tema, /"@type":"ItemList"/)
    assert.match(tema, /"position":1,"url":"[^"]+\/entidade\/dominios-pt"/)
    const privada = await (await get('/?q=evora')).text()
    assert.match(privada, /name="robots" content="noindex"/)
    assert.doesNotMatch(privada, /"@type":"ItemList"/)
    assert.doesNotMatch(html, /Observação confidencial/)
    for (const termo of [
      'Para a organização',
      'Para os utilizadores',
      'O que fazer agora',
      f.canal,
      f.fontes[0],
      'https://haveibeenpwned.com/',
    ])
      assert.ok(html.includes(termo), termo)
    assert.match(await (await get('/?q=evora&ano=2022')).text(), /Comunicado de Évora/)
    assert.doesNotMatch(await (await get('/?q=evora&ano=2023')).text(), /Comunicado de Évora/)
  })
  await t.test('a revisão privada conserva a versão publicada até à substituição', async () => {
    assert.equal(
      (
        await agir(7, 'guardar', {
          ...campos,
          titulo: 'Atualização do aviso',
          marcos: '2022-10-15 | ' + f.fontes[0] + ' | Facto ainda em revisão.',
        })
      ).status,
      303,
    )
    const html = await (await get(publica)).text()
    assert.match(html, /Comunicado de Évora/)
    assert.doesNotMatch(html, /Atualização do aviso/)
    assert.doesNotMatch(html, /Facto ainda em revisão/)
    assert.match(html, /A entidade publicou um esclarecimento\./)
    await verificarCanais(true)
    assert.match(await (await get('/relatorio/2022')).text(), /Comunicado de Évora/)
    assert.match(await (await get('/brechas/2022/setor-tecnologia')).text(), /Comunicado de Évora/)
    assert.equal((await get('/brechas/2022/2022')).status, 404)
    assert.doesNotMatch(await (await get('/instituicoes')).text(), /href="\/entidade\/dominios-pt"/)
    assert.match(await (await get('/empresas')).text(), /href="\/entidade\/dominios-pt"/)
    assert.match(await (await get('/entidade/dominios-pt')).text(), /Comunicado de Évora/)
    assert.equal((await agir(8, 'rever')).status, 303)
    assert.equal((await agir(9, 'aprovar', { conferido: 'sim' })).status, 303)
    assert.equal((await agir(10, 'publicar')).status, 303)
    assert.match(await (await get(publica)).text(), /Atualização do aviso/)
  })
  await t.test('retirada fundamentada', async () => {
    assert.equal((await agir(11, 'retirar')).status, 422)
    assert.equal((await agir(11, 'retirar', { motivo: 'Informação revista' })).status, 303)
    assert.equal((await get(publica)).status, 404)
    assert.doesNotMatch(await (await get('/entidades')).text(), /Dominios.pt/)
    assert.equal((await get('/entidade/dominios-pt')).status, 404)
    await verificarCanais(false)
  })
  await t.test('a paginação conserva os filtros e separa o trabalho da versão pública', async () => {
    const db = abrir(process.env.BRECHAS_DB!)
    try {
      const inserir = db.prepare(`INSERT INTO fichas(id,estado,versao,atualizada,publicada,trabalho,visivel)
        VALUES(?,'Por validar',1,?,?,?,?)`)
      const quando = '2026-03-01T10:00:00Z'
      for (let i = 0; i < 56; i++) {
        const entidade = 'Évora ' + String(Math.min(i, 54)).padStart(2, '0')
        const trabalho = JSON.stringify({ ...f, entidade, titulo: 'Título privado ' + i })
        const visivel = JSON.stringify({ ...f, entidade, titulo: 'Artigo público ' + i })
        inserir.run('evora-' + i, quando, quando, trabalho, visivel)
      }
    } finally {
      db.close()
    }
    const url = '/admin?q=evora&estado=Por+validar&pagina=2'
    assert.equal((await get(url)).headers.get('location'), login)
    const resposta = await get(url, true)
    assert.match(resposta.headers.get('cache-control')!, /no-store/)
    const html = await resposta.text()
    assert.equal(html.match(/case-link admin-item/g)?.length, 25)
    assert.match(html, /26–50 de 56/)
    assert.match(html, /Por validar \(56\)/)
    assert.ok(html.replaceAll('&amp;', '&').includes('/admin?q=evora&estado=Por+validar&pagina=3#lista'))
    assert.match(html, /Título privado 30/)
    const primeira = await (await get('/entidades')).text()
    assert.match(primeira, /1–50 de 55/)
    assert.doesNotMatch(primeira, /Évora 54|Título privado/)
    const segunda = await (await get('/entidades?pagina=2')).text()
    assert.match(segunda, /Artigo público 54/)
    assert.match(segunda, /Artigo público 55/)
    assert.doesNotMatch(segunda, /Título privado/)
    const unica = await (await get('/entidades?q=evora+54')).text()
    assert.match(unica, /Artigo público 55/)
    assert.doesNotMatch(unica, /Artigo público 53/)
    const guardadas = await (await get('/minhas-empresas')).text()
    assert.match(guardadas, /<template id="casos-disponiveis">[\s\S]*data-caso="evora-54"[\s\S]*<\/template>/)
    assert.doesNotMatch(guardadas, /Título privado/)
    assert.equal((await (await get('/dados/registo.json')).json()).length, 56)
  })
  await t.test('fim da sessão', async () => {
    assert.equal((await post('/admin/sair', {})).status, 303)
    assert.equal((await get('/admin', true)).headers.get('location'), login)
  })
})
