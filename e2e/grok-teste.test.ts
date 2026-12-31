import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { consultarTeste, type DepositoTeste } from '../scripts/grok-dev/teste.ts'
import { DatabaseSync } from 'node:sqlite'
import { validarGrok } from '../src/server/grok-pistas.ts'
import { receberPistas, type Deposito, type Medidas } from '../scripts/grok-dev/pistas.ts'
import { assinaturaConsulta, consultaGrok, portal, recursoTeste } from '../src/server/grok-oauth.ts'

const id = randomBytes(16).toString('hex')
const exemplo = {
  title: 'Incidente de teste em Portugal',
  country: 'PT',
  requires_editorial_validation: true,
  publication_date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' }),
  sources: [{ url: 'https://x.com/CanalExemplo/status/1900000000000000123' }],
}
const lote = { source: 'grok', status: 'success', total_leads: 2, leads: [exemplo, exemplo], dry_run: false }
function preparar() {
  const registos = new Map<string, NonNullable<Awaited<ReturnType<Deposito['ler']>>>>()
  const medidas: Medidas[] = []
  let versao = 0
  const bd: Deposito = {
    async ler(caminho) {
      assert.match(caminho, /^fila-v2\//)
      return structuredClone(registos.get(caminho))
    },
    async gravar(caminho, valor, etag) {
      assert.match(caminho, /^fila-v2\//)
      if (registos.get(caminho)?.etag !== etag) throw Error()
      registos.set(caminho, { valor: structuredClone(valor), etag: String(++versao) })
    },
  }
  async function chamar(args: object) {
    const req = new Request(recursoTeste, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'submeter_pistas_grok', arguments: args },
      }),
    })
    const resp = await receberPistas(req, (m) => medidas.push(m), bd)
    assert.equal(resp.status, 200)
    return (await resp.json()).result
  }
  return { registos, medidas, bd, chamar }
}
test('A simulação, o lote vazio e uma referência inválida não acedem ao armazenamento', async () => {
  const { chamar, bd, registos } = preparar()
  let leituras = 0
  bd.ler = async () => {
    leituras++
    throw Error()
  }
  for (const args of [
    { ...lote, dry_run: true },
    { ...lote, dry_run: undefined },
    { ...lote, status: 'no_results', total_leads: 0, leads: [] },
  ]) {
    const d = (await chamar(args)).structuredContent
    assert.equal(d.verified, false)
    assert.equal(d.inserted, 0)
    assert.equal(d.read_back, null)
  }
  assert.equal(
    (await chamar({ ...lote, leads: [{ ...exemplo, country: 'ES' }], total_leads: 1 })).isError,
    true,
  )
  assert.equal(leituras, 0)
  assert.equal(registos.size, 0)
})
test('Grava 25 lotes de cinco pistas, atravessa o limite de página e conserva as atualizações', async () => {
  const { chamar, registos } = preparar()
  const enviar = (k: number) =>
    chamar({
      ...lote,
      total_leads: 5,
      leads: Array.from({ length: 5 }, (_, i) => ({
        ...exemplo,
        organisation: 'Exemplo',
        sources: [{ url: 'https://x.com/Canal/status/' + (1000 + k * 5 + i) }],
      })),
    })
  for (let n = 0; n < 25; n++) {
    const r = (await enviar(n)).structuredContent
    assert.deepEqual([r.inserted, r.read_back, r.verified, r.published], [5, 5, true, 0])
  }
  assert.equal(registos.size, 2)
  assert.equal(registos.get('fila-v2/bloco-0.json')?.valor.lotes.length, 24)
  assert.equal((await enviar(1)).structuredContent.duplicates, 5)
  assert.equal((await chamar(lote)).structuredContent.inserted, 1)
  const outra = { ...exemplo, summary: 'Nova informação a verificar' }
  assert.equal((await chamar({ ...lote, leads: [exemplo, outra] })).structuredContent.inserted, 1)
  assert.ok(!JSON.stringify([...registos.values()]).includes('Canal'))
})
test('Envios simultâneos, confirmação perdida e falha de integridade', async () => {
  const { chamar, bd } = preparar()
  const resultados = await Promise.all([chamar(lote), chamar(lote)])
  assert.deepEqual(resultados.map((r) => r.structuredContent.inserted).sort(), [0, 1])
  const gravar = bd.gravar
  bd.gravar = async (...args) => {
    await gravar(...args)
    throw Error()
  }
  const enviar = (title: string) => chamar({ ...lote, total_leads: 1, leads: [{ ...exemplo, title }] })
  const concorrentes = await Promise.all([enviar('Versão A'), enviar('Versão B')])
  assert.deepEqual(
    concorrentes.map((r) => r.structuredContent.inserted),
    [1, 1],
  )
  bd.gravar = async () => {}
  assert.equal((await enviar('Sem escrita')).isError, true)
  bd.gravar = async (nome, v, etag) => {
    v.lotes.at(-1)!.pistas[0].title = 'Outra'
    await gravar(nome, v, etag)
  }
  assert.equal((await enviar('Incorreta')).isError, true)
})
test('A vista privada lê apenas o par selecionado e exclui credenciais, campos auxiliares e escrita', async () => {
  const segunda = {
    ...exemplo,
    title: 'Portugal & empresas',
    sources: [{ url: 'https://x.com/CanalExemplo/status/1900000000000000124' }],
  }
  const registos = new Map<string, Uint8Array>()
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE teste(id TEXT PRIMARY KEY,titulo TEXT,data TEXT,fonte TEXT,marca TEXT) WITHOUT ROWID')
  for (const p of validarGrok({ ...lote, leads: [exemplo, segunda] }).pistas)
    db.prepare('INSERT INTO teste VALUES(?,?,?,?,?)').run(p.id, p.titulo, p.data, p.fonte, 'marca')
  registos.set('testes/grok/' + id + '.sqlite', db.serialize())
  db.close()
  const bd: DepositoTeste = {
    async ler(caminho) {
      return registos.get(caminho)
    },
  }
  const segredo = randomBytes(48).toString('base64url')
  const selecao = id + '.' + new Date().toISOString().slice(0, 10)
  const corpo = (agora = Date.now()) => {
    const v = agora + '.' + randomBytes(16).toString('hex')
    return 'bilhete=' + v + '.' + assinaturaConsulta(segredo, v)
  }
  const abrir = (body: string, headers: Record<string, string> = {}, escolha = selecao) =>
    consultarTeste(
      new Request(consultaGrok, {
        method: 'POST',
        headers: {
          origin: portal,
          'sec-fetch-dest': 'iframe',
          'content-type': 'application/x-www-form-urlencoded',
          ...headers,
        },
        body,
      }),
      segredo,
      escolha,
      bd,
    )
  const ler = bd.ler
  let leituras = 0
  bd.ler = async (caminho) => {
    assert.equal(caminho, 'testes/grok/' + id + '.sqlite')
    leituras++
    return ler(caminho)
  }
  for (const headers of [
    { origin: 'https://grok.com' },
    { 'sec-fetch-dest': 'document' },
    { authorization: 'Bearer extra' },
  ] as Record<string, string>[])
    assert.equal((await abrir(corpo(), headers)).status, 403)
  for (const entrada of [
    corpo() + '&id=' + id,
    corpo(Date.now() - 61000),
    corpo(Date.now() + 61000),
    corpo().slice(0, -1),
    'x'.repeat(161),
  ])
    assert.equal((await abrir(entrada)).status, 403)
  for (const escolha of [id + '.2020-01-01', '../invalido', ''])
    assert.equal((await abrir(corpo(), {}, escolha)).status, 410)
  assert.equal(leituras, 0)
  const v = corpo()
  const r = await abrir(v)
  assert.equal(r.status, 200)
  assert.equal(leituras, 1)
  assert.ok(r.headers.get('content-security-policy')?.includes('frame-ancestors ' + portal))
  assert.equal(r.headers.get('access-control-allow-origin'), null)
  const html = await r.text()
  assert.equal(html.split('<article>').length, 3)
  assert.ok(html.includes('Portugal &amp; empresas') && html.includes(exemplo.title))
  assert.ok(html.includes('https://x.com/i/status/1900000000000000124'))
  for (const valor of [segredo, id, v.slice(8), 'CanalExemplo', '<script', '<form', 'marca'])
    assert.ok(!html.includes(valor))
  const bytes = [...registos.values()][0]
  assert.equal(registos.size, 1)
  bd.ler = async () => undefined
  assert.equal((await abrir(corpo())).status, 410)
  bd.ler = async () => bytes.slice(0, 15)
  assert.equal((await abrir(corpo())).status, 503)
})
