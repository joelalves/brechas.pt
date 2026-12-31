import { test, type TestContext } from 'node:test'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { consultarFila, receberPistas, type Deposito } from '../scripts/grok-dev/pistas.ts'
import { abrir } from '../src/server/db.ts'
import { publicadas } from '../src/server/editorial.ts'
import { atualizarFilaGrok, prepararFilaGrok, contextoGrok } from '../src/server/fila-grok.ts'
import { emissor, portal, recursoTeste } from '../src/server/grok-oauth.ts'
import { arquivarPista, filaPistas, idPublica, paginaPistas } from '../src/server/pistas.ts'
import { reverGrokDev } from '../src/server/ronda.ts'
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
  const revisoes = await reverGrokDev(db)
  assert.equal(revisoes.length, 7)
  const id = idPublica('https://x.com/i/status/1001')
  assert.equal(lerRevisoesGrok(db, [id]).get(id)?.estado, 'oficial')
  assert.equal(revisoes.filter((r) => r.estado === 'pendente').length, 6)
  assert.equal(pedidos.filter((u) => u === comunicado).length, 1)
  assert.ok(
    !pedidos.some((u) => u.includes('x.com/') || u.includes('consulta-teste') || u.includes('ai-gateway')),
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

test('Uma correção recebida durante a análise aguarda a ronda seguinte, sem duplicar a pista', async (t) => {
  const { db, enviar } = preparar(t)
  assert.equal(paginaPistas(db, null, true).pagina.total, 0)
  await enviar([sinal(1)])
  const antes = await atualizarFilaGrok(db)
  assert.equal(antes?.pendentes, 1)
  const id = idPublica('https://x.com/i/status/1001')
  const anterior = await reverGrokDev(db)
  assert.equal(anterior[0].estado, 'oficial')
  await enviar([{ ...sinal(1), summary: 'Retificação da pista durante a consulta' }])
  const depois = await atualizarFilaGrok(db)
  assert.equal(depois?.novas, 0)
  assert.notEqual(antes?.versao, depois?.versao)
  assert.equal(paginaPistas(db, null, true).pagina.total, 1)
  guardarRevisoesGrok(db, anterior)
  assert.equal(lerRevisoesGrok(db, [id]).size, 0)
  await reverGrokDev(db)
  assert.equal(lerRevisoesGrok(db, [id]).size, 1)
  const futura = Date.now() + 40 * 86400000
  assert.equal(pesquisaGrok(filaPistas(db).pendentes, futura, contextoGrok(db, [id]))?.sinais.size, 1)
  assert.equal(publicadas(db).length, 0)
})
