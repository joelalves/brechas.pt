import { test, type TestContext } from 'node:test'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { consultarFila, receberPistas, type Deposito } from '../scripts/grok-dev/pistas.ts'
import { abrir } from '../src/server/db.ts'
import { criar, publicadas } from '../src/server/editorial.ts'
import { lerFicha } from '../src/data/registro.ts'
import { pistasAssociadas } from '../src/server/associacoes-pistas.ts'
import {
  arquivoPrazoGrok,
  atualizarFilaGrok,
  prepararFilaGrok,
  contextoGrok,
} from '../src/server/fila-grok.ts'
import { emissor, portal, recursoTeste } from '../src/server/grok-oauth.ts'
import { arquivarPista, guardarPistas, filaPistas, idPublica, paginaPistas } from '../src/server/pistas.ts'
import { integrar } from '../src/server/recolha.ts'
import { prazoGrok, recebidaGrok, pareceresPreservadosGrok } from '../src/server/prazo-grok.ts'
import { preparar as rondaCompleta, reverGrok } from '../src/server/ronda.ts'
import { guardarRevisoesGrok, lerRevisoesGrok, pesquisaGrok } from '../src/server/revisao-grok.ts'

const dia = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' })
const comunicado = 'https://www.cnpd.pt/comunicacao-publica/noticias/nota-triagem/'
const sinal = (n: number) => ({
  country: 'PT',
  organisation: n === 1 ? 'Exemplo' : 'Ficticia' + n,
  title: 'Pista privada sobre dados em Portugal ' + n,
  summary: 'Informação não confirmada',
  sources: [
    { url: 'https://x.com/CanalExemplo/status/' + (1000 + n) },
    ...(n === 1 ? [{ url: comunicado }] : []),
  ],
  publication_date: dia,
  requires_editorial_validation: true,
  official_confirmation: n !== 1,
  data_exposure_confirmed: n !== 1,
})
function preparar(t: TestContext) {
  const segredo = randomBytes(48).toString('base64url')
  const anterior = process.env
  process.env = {
    VERCEL_ENV: 'preview',
    VERCEL_GIT_COMMIT_REF: 'dev',
    VERCEL_BRANCH_URL: new URL(portal).host,
    BRECHAS_DEV_OAUTH_LINK: segredo,
    BRECHAS_DEV_EDICAO: 'test',
    BRECHAS_DEV_BLOB_STORE_ID: 'store_teste',
  }
  const db = abrir(':memory:')
  t.after(() => {
    db.close()
    process.env = anterior
  })
  const valores = new Map<string, NonNullable<Awaited<ReturnType<Deposito['ler']>>>>()
  let versao = 0
  const bd: Deposito = {
    async ler(caminho) {
      assert.match(caminho, /^fila-v2\//)
      return structuredClone(valores.get(caminho))
    },
    async gravar(caminho, valor, etag) {
      assert.match(caminho, /^fila-v2\//)
      assert.equal(valores.get(caminho)?.etag, etag)
      valores.set(caminho, { valor: structuredClone(valor), etag: String(++versao) })
    },
  }
  async function enviar(leads: ReturnType<typeof sinal>[]) {
    const req = new Request(recursoTeste, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'submeter_pistas_grok',
          arguments: {
            source: 'grok',
            status: 'success',
            dry_run: false,
            execution_id: 'teste-local',
            total_leads: leads.length,
            leads,
          },
        },
      }),
    })
    const r = await receberPistas(req, () => {}, bd)
    const recibo = (await r.json()).result.structuredContent
    assert.ok(recibo.verified)
    assert.equal(recibo.published, 0)
    return recibo.inserted
  }
  const pedidos: string[] = []
  const interno = emissor + '/interno/fila-dev'
  const simular = { adulterar: false }
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    pedidos.push(url)
    if (url === interno) {
      assert.equal(init.redirect, 'error')
      const r = await consultarFila(new Request(url, init), segredo, bd)
      if (simular.adulterar) r.headers.delete('X-Fila-Grok')
      return r
    }
    assert.equal(init.redirect, 'manual')
    assert.ok(!init.body)
    if (url === 'https://www.cnpd.pt/comunicacao-publica/noticias/')
      return new Response('<a href="/">Início</a>')
    if (url === comunicado)
      return new Response(
        '<article><h1>Exemplo confirma fuga de dados pessoais</h1><time datetime="' +
          dia +
          '"></time><p>A empresa portuguesa Exemplo confirmou uma fuga de dados pessoais em Portugal. Os dados expostos incluem email e telefone.</p></article>',
      )
    return new Response('<rss><channel></channel></rss>')
  })
  return { db, simular, pedidos, enviar }
}

test('DEV com dados fictícios · 2 + 5 pistas, 7 revistas, 1 fonte oficial simulada, 6 por confirmar e 0 publicações', async (t) => {
  const { db, enviar, pedidos } = preparar(t)
  assert.equal(await enviar([sinal(1), sinal(2)]), 2)
  assert.equal(await enviar([3, 4, 5, 6, 7].map(sinal)), 5)
  assert.equal(await enviar([sinal(1), sinal(2)]), 0)
  assert.equal(filaPistas(db).pendentes.length, 0)
  const fila = await prepararFilaGrok(db)
  assert.equal(fila?.aplicar?.(db), 7)
  assert.equal(fila?.aplicar?.(db), 0)
  assert.equal((await prepararFilaGrok(db))?.estado, 'vazia')
  const revisoes = await reverGrok(db)
  assert.equal(revisoes.length, 7)
  const id = idPublica('https://x.com/i/status/1001')
  assert.equal(lerRevisoesGrok(db, [id]).get(id)?.estado, 'oficial')
  assert.equal(revisoes.filter((r) => r.estado === 'pendente').length, 6)
  assert.equal(pedidos.filter((u) => u === comunicado).length, 1)
  assert.ok(
    !pedidos.some(
      (u) =>
        (u.includes('x.com/') && !u.startsWith('https://publish.x.com/oembed?')) ||
        u.includes('consulta-teste') ||
        u.includes('ai-gateway'),
    ),
  )
  assert.equal(contextoGrok(db, [id]).get(id)?.execucao, 'teste-local')
  assert.equal(filaPistas(db).pendentes.length, 7)
  assert.equal(publicadas(db).length, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM fichas').get()?.n, 0)
  assert.ok(arquivarPista(db, id))
  assert.equal(await enviar([{ ...sinal(1), summary: 'Retificação do sinal' }]), 1)
  assert.equal((await prepararFilaGrok(db))?.aplicar?.(db), 0)
  assert.equal(filaPistas(db).pendentes.length, 6)
})
test('Importação assinada, sem acesso em produção e sem avançar o cursor após falha', async (t) => {
  const { db, enviar, pedidos, simular } = preparar(t)
  process.env.VERCEL_ENV = 'production'
  assert.equal(await prepararFilaGrok(db), undefined)
  assert.equal(pedidos.length, 0)
  process.env.VERCEL_ENV = 'preview'
  await enviar([sinal(2)])
  simular.adulterar = true
  assert.equal((await prepararFilaGrok(db))?.estado, 'indisponivel')
  assert.equal(filaPistas(db).pendentes.length, 0)
  simular.adulterar = false
  const pacote = await prepararFilaGrok(db)
  db.exec('CREATE TABLE grok_contexto_v2(falha TEXT)')
  assert.throws(() => pacote?.aplicar?.(db))
  assert.equal(filaPistas(db).pendentes.length, 0)
  db.exec('DROP TABLE grok_contexto_v2')
  assert.equal((await prepararFilaGrok(db))?.aplicar?.(db), 1)
  const novo = { ...sinal(2), summary: 'Retificação recebida' }
  await enviar([novo])
  assert.equal((await prepararFilaGrok(db))?.aplicar?.(db), 0)
  const id = filaPistas(db).pendentes[0].id
  assert.equal(contextoGrok(db, [id]).get(id)?.dados.summary, novo.summary)
})
test('Retoma por blocos após 73 envios, incluindo envios durante a leitura', async (t) => {
  const { db, enviar } = preparar(t)
  for (let n = 1; n <= 73; n++) assert.equal(await enviar([sinal(n)]), 1)
  const pagina = await prepararFilaGrok(db)
  assert.equal(pagina?.estado, 'parcial')
  assert.equal(pagina?.aplicar?.(db), 72)
  const segunda = await prepararFilaGrok(db)
  await enviar([sinal(74)])
  assert.equal(segunda?.aplicar?.(db), 1)
  assert.equal((await prepararFilaGrok(db))?.aplicar?.(db), 1)
  assert.equal(filaPistas(db).pendentes.length, 74)
  assert.equal((await prepararFilaGrok(db))?.estado, 'vazia')
})

test('O MCP associa na receção e desfaz a ligação quando o Grok corrige as fontes', async (t) => {
  const { db, enviar } = preparar(t)
  const caso = 'https://threat.pt/pt/ciberataques/teste-privado-2026-12'
  const ficha = criar(
    db,
    lerFicha(
      new URLSearchParams({
        entidade: 'Exemplo',
        titulo: 'Alegação sob análise',
        fontes: caso,
        emInvestigacao: 'sim',
        certeza: 'Exposição por confirmar',
      }),
    ),
    'editor',
  )
  const fonte = { url: caso }
  await enviar([{ ...sinal(2), sources: [...sinal(2).sources, fonte] }])
  await atualizarFilaGrok(db)
  assert.equal(pistasAssociadas(db, null, ficha).pagina.total, 1)
  await enviar([sinal(2)])
  await atualizarFilaGrok(db)
  assert.equal(pistasAssociadas(db, null).pagina.total, 0)
  assert.equal(paginaPistas(db, null, true).pagina.total, 1)
  await enviar([{ ...sinal(3), sources: [fonte] }])
  await atualizarFilaGrok(db)
  assert.equal(pistasAssociadas(db, null, ficha).pistas[0].fonte, caso)
  assert.equal(contextoGrok(db, [idPublica(caso)]).size, 1)
  assert.equal(publicadas(db).length, 0)
})

test('Uma correção recebida durante a análise aguarda a ronda seguinte, sem duplicar a pista', async (t) => {
  const { db, enviar } = preparar(t)
  assert.equal(paginaPistas(db, null, true).pagina.total, 0)
  await enviar([sinal(1)])
  const antes = await atualizarFilaGrok(db)
  assert.equal(antes?.pendentes, 1)
  const id = idPublica('https://x.com/i/status/1001')
  const anterior = await reverGrok(db)
  assert.equal(anterior[0].estado, 'oficial')
  await enviar([{ ...sinal(1), summary: 'Retificação da pista durante a consulta' }])
  const depois = await atualizarFilaGrok(db)
  assert.equal(depois?.novas, 0)
  assert.notEqual(antes?.versao, depois?.versao)
  assert.equal(paginaPistas(db, null, true).pagina.total, 1)
  guardarRevisoesGrok(db, anterior)
  assert.equal(lerRevisoesGrok(db, [id]).size, 0)
  await reverGrok(db)
  assert.equal(lerRevisoesGrok(db, [id]).size, 1)
  const futura = Date.now() + 40 * 86400000
  assert.equal(pesquisaGrok(filaPistas(db).pendentes, futura, contextoGrok(db, [id]))?.sinais.size, 1)
  assert.equal(publicadas(db).length, 0)
})

const diaMs = 86400000
test('Grok · só a recolha completa arquiva aos 14 dias da receção, sem apagar ou publicar', async (t) => {
  const { db, enviar } = preparar(t)
  const inicio = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now: inicio })
  integrar(db, [], 'manual')
  const noticias = publicadas(db)
  const noticiaAntiga = new Date(inicio - 10 * diaMs).toISOString().slice(0, 10)
  const lead = { ...sinal(2), publication_date: noticiaAntiga }
  await enviar([lead])
  t.mock.timers.tick(diaMs)
  await enviar([{ ...lead, title: 'Novo título da mesma referência' }])
  await atualizarFilaGrok(db)
  const id = idPublica('https://x.com/i/status/1002')
  assert.equal(recebidaGrok(contextoGrok(db, [id]).get(id)!), inicio)
  const alheia = 'https://exemplo.invalid/arquivo-noticias'
  guardarPistas(db, [
    {
      id: 'F23',
      nome: 'Outro canal',
      falhou: false,
      lidas: 1,
      selecionadas: [],
      pistas: [{ id: idPublica(alheia), titulo: 'Outra pista', data: noticiaAntiga, fonte: alheia }],
    },
  ])
  t.mock.timers.tick(12 * diaMs)
  await enviar([{ ...lead, summary: 'Resumo reformulado' }])
  await atualizarFilaGrok(db)
  assert.equal(recebidaGrok(contextoGrok(db, [id]).get(id)!), inicio)
  const executar = async (nome: string) => {
    const ronda = await rondaCompleta(db, nome, new Date().toISOString().slice(0, 13))
    return integrar(db, ronda.resultados, 'horária', false, ronda)
  }
  t.mock.timers.tick(diaMs - 1)
  assert.equal((await executar('antes')).triagemPistas?.arquivadas, 0)
  assert.equal(arquivoPrazoGrok(db, null).pagina.total, 0)
  t.mock.timers.tick(1)
  assert.equal((await reverGrok(db)).length, 1)
  assert.equal(paginaPistas(db, null, true).pagina.total, 1)
  const r = await executar('limite')
  assert.equal(r.triagemPistas?.prazoGrok, 1)
  assert.equal(r.triagemPistas?.arquivadas, 1)
  assert.equal(r.triagemPistas?.pendentes, 1)
  assert.equal(r.publicadas, 0)
  assert.deepEqual(publicadas(db), noticias)
  assert.equal(filaPistas(db).pendentes[0].fonte, alheia)
  assert.equal(paginaPistas(db, null, true).pagina.total, 0)
  assert.equal(arquivoPrazoGrok(db, null).pistas[0].id, id)
  assert.equal(lerRevisoesGrok(db, [id]).get(id)?.quando, new Date(inicio + 14 * diaMs).toISOString())
  assert.equal(contextoGrok(db, [id]).get(id)?.dados.summary, 'Resumo reformulado')
  assert.equal(db.prepare('SELECT ronda FROM triagem_pistas WHERE id=?').get(id)?.ronda, 'limite')
  assert.equal((await executar('seguinte')).triagemPistas?.arquivadas, 0)
  await enviar([{ ...lead, summary: 'Reenvio posterior' }])
  await atualizarFilaGrok(db)
  assert.equal(paginaPistas(db, null, true).pagina.total, 0)
  assert.equal(arquivoPrazoGrok(db, null).pagina.total, 1)
})

test('Grok · proteger provas, desmentidos e conflitos após falha do leitor ou correção', async (t) => {
  const { db, enviar } = preparar(t)
  const inicio = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now: inicio })
  await enviar([2, 3, 4, 5, 6].map(sinal))
  await atualizarFilaGrok(db)
  const pareceres = await reverGrok(db)
  const estados = ['oficial', 'cruzada', 'parcial', 'negativa', 'conflito'] as const
  const provas = pareceres.map((r, i) => ({ ...r, estado: estados[i], fontes: [comunicado] }))
  guardarRevisoesGrok(db, provas)
  const ids = provas.map((r) => r.id)
  t.mock.timers.tick(prazoGrok)
  const agora = new Date().toISOString()
  assert.equal(
    guardarRevisoesGrok(
      db,
      provas.map((r) => ({ ...r, quando: agora })),
    ).size,
    0,
  )
  await enviar([{ ...sinal(2), summary: 'Texto corrigido' }])
  await atualizarFilaGrok(db)
  t.mock.timers.tick(1)
  const recentes = await reverGrok(db)
  const semAcesso = recentes.map((r) => ({ ...r, estado: 'indisponivel' as const }))
  assert.equal(guardarRevisoesGrok(db, semAcesso).size, 0)
  const protegidas = pareceresPreservadosGrok(db, ids)
  assert.equal(protegidas.size, 5)
  for (const p of provas) assert.deepEqual(protegidas.get(p.id)?.fontes, [comunicado])
  assert.equal(paginaPistas(db, null, true).pagina.total, 5)
})

test('Grok · uma alteração concorrente impede arquivo obsoleto e uma falha reverte a operação inteira', async (t) => {
  const { db, enviar } = preparar(t)
  const inicio = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now: inicio })
  await enviar([sinal(2)])
  await atualizarFilaGrok(db)
  const id = idPublica('https://x.com/i/status/1002')
  db.prepare("UPDATE grok_contexto_v2 SET dados=json_remove(dados,'$.primeiraRececao')").run()
  t.mock.timers.tick(prazoGrok)
  const antiga = await rondaCompleta(db, 'anterior')
  await enviar([{ ...sinal(2), summary: 'Atualização durante a ronda' }])
  await atualizarFilaGrok(db)
  const parcial = integrar(db, antiga.resultados, 'manual', false, antiga)
  assert.equal(parcial.triagemPistas?.arquivadas, 0)
  assert.equal(recebidaGrok(contextoGrok(db, [id]).get(id)!), inicio)
  assert.equal(lerRevisoesGrok(db, [id]).size, 0)
  t.mock.timers.tick(1)
  const nova = await rondaCompleta(db, 'atual')
  db.exec(
    "CREATE TRIGGER travar BEFORE UPDATE OF arquivada ON pistas BEGIN SELECT RAISE(ABORT,'falha no arquivo'); END",
  )
  assert.throws(() => integrar(db, nova.resultados, 'manual', false, nova), /falha no arquivo/)
  assert.equal(paginaPistas(db, null, true).pagina.total, 1)
  assert.equal(lerRevisoesGrok(db, [id]).size, 0)
  db.exec('DROP TRIGGER travar')
  assert.equal(integrar(db, nova.resultados, 'manual', false, nova).triagemPistas?.prazoGrok, 1)
})

test('Grok · a compactação de 128 pistas por prazo preserva dados, pareceres e paginação', async (t) => {
  const { db, enviar } = preparar(t)
  const inicio = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now: inicio })
  for (let n = 2; n < 130; n += 5)
    await enviar(Array.from({ length: Math.min(5, 130 - n) }, (_, i) => sinal(n + i)))
  await atualizarFilaGrok(db)
  t.mock.timers.tick(prazoGrok)
  const r = await rondaCompleta(db, 'compactar')
  assert.equal(integrar(db, r.resultados, 'manual', false, r).triagemPistas?.prazoGrok, 128)
  const arquivo = arquivoPrazoGrok(db, '6')
  assert.equal(arquivo.pagina.total, 128)
  assert.equal(arquivo.pistas.length, 3)
  assert.ok(
    arquivo.pistas.every((p) => p.titulo.includes('Pista privada') && p.fonte.startsWith('https://x.com/')),
  )
  assert.equal(db.prepare('SELECT count(*) AS n FROM pistas WHERE lote IS NOT NULL').get()?.n, 128)
  assert.equal(db.prepare('SELECT count(*) AS n FROM verificacoes_grok').get()?.n, 128)
  assert.equal(db.prepare('SELECT count(*) AS n FROM grok_contexto_v2').get()?.n, 128)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('Grok · a última leitura protege novos indícios e só arquiva sinais sem informação útil', async (t) => {
  const { db, enviar } = preparar(t)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  await enviar([2, 3, 4, 5, 6].map(sinal))
  await atualizarFilaGrok(db)
  t.mock.timers.tick(prazoGrok + 1)
  const ronda = await rondaCompleta(db, 'ultima-leitura')
  const estados = ['pendente', 'adiada', 'indisponivel', 'parcial', 'conflito'] as const
  assert.equal(ronda.verificacoesGrok?.length, 5)
  for (const [i, r] of ronda.verificacoesGrok!.entries()) {
    r.estado = estados[i]
    if (i >= 3) r.fontes = [comunicado]
  }
  const relatorio = integrar(db, ronda.resultados, 'manual', false, ronda)
  assert.equal(relatorio.triagemPistas?.prazoGrok, 3)
  assert.equal(relatorio.triagemPistas?.pendentes, 2)
  assert.deepEqual(
    new Set(arquivoPrazoGrok(db, null).pistas.map((p) => p.id)),
    new Set(ronda.verificacoesGrok!.slice(0, 3).map((r) => r.id)),
  )
  assert.deepEqual(
    new Set(filaPistas(db).pendentes.map((p) => p.id)),
    new Set(ronda.verificacoesGrok!.slice(3).map((r) => r.id)),
  )
})
