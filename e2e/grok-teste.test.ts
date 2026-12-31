import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { consultarTeste, testarPistas, type DepositoTeste } from '../scripts/grok-dev/teste.ts'
import type { Medidas } from '../scripts/grok-dev/pistas.ts'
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
  const registos = new Map<string, Uint8Array>()
  const medidas: Medidas[] = []
  const bd: DepositoTeste = {
    async ler(caminho) {
      return registos.get(caminho)?.slice()
    },
    async criar(caminho, imagem) {
      if (registos.has(caminho)) throw Error()
      registos.set(caminho, imagem.slice())
    },
  }
  async function chamar(args: object, teste = id) {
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
    const resp = await testarPistas(req, teste, (m) => medidas.push(m), bd)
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
  assert.equal((await chamar(lote, '../invalido')).isError, true)
  assert.equal(leituras, 0)
  assert.equal(registos.size, 0)
})
test('O ensaio relê o SQLite, confirma os campos, recusa outro lote e não duplica', async () => {
  const { chamar, medidas, registos } = preparar()
  const primeiro = (await chamar(lote)).structuredContent
  assert.deepEqual(primeiro, {
    environment: 'test',
    test_id: id,
    dry_run: false,
    received: 2,
    unique_in_batch: 1,
    inserted: 1,
    duplicates: 1,
    read_back: 1,
    verified: true,
    published: 0,
  })
  assert.equal(registos.size, 1)
  const bytes = registos.get('testes/grok/' + id + '.sqlite')!
  assert.equal(Buffer.from(bytes).subarray(0, 15).toString(), 'SQLite format 3')
  assert.equal(Buffer.from(bytes).includes('CanalExemplo'), false)
  assert.deepEqual((await chamar(lote)).structuredContent, { ...primeiro, inserted: 0, duplicates: 2 })
  assert.equal(
    (await chamar({ ...lote, total_leads: 1, leads: [{ ...exemplo, title: 'Título alterado' }] })).isError,
    true,
  )
  assert.equal(medidas[2].estado, 'teste_outro_lote')
  assert.equal(JSON.stringify(medidas).includes(exemplo.title), false)
  assert.equal((await chamar(lote, randomBytes(16).toString('hex'))).structuredContent.inserted, 1)
  assert.equal(registos.size, 2)
})
test('Dois pedidos simultâneos só contabilizam uma inserção', async () => {
  const { chamar, registos } = preparar()
  const resultados = await Promise.all([chamar(lote), chamar(lote)])
  assert.deepEqual(resultados.map((r) => r.structuredContent.inserted).sort(), [0, 1])
  assert.equal(registos.size, 1)
})
test('A leitura é obrigatória mesmo com escrita aceite e falha de integridade', async () => {
  const { chamar, medidas, registos, bd } = preparar()
  bd.ler = async () => undefined
  assert.equal((await chamar(lote)).isError, true)
  assert.equal(registos.size, 1)
  bd.ler = async () => new Uint8Array(512)
  assert.equal((await chamar(lote)).isError, true)
  assert.ok(medidas.every((m) => m.estado === 'teste_sem_confirmacao'))
})

test('A vista privada lê apenas o par selecionado e exclui credenciais, campos auxiliares e escrita', async () => {
  const { chamar, bd, registos } = preparar()
  const segunda = {
    ...exemplo,
    title: 'Portugal & empresas',
    sources: [{ url: 'https://x.com/CanalExemplo/status/1900000000000000124' }],
  }
  const resposta = await chamar({ ...lote, leads: [exemplo, segunda] })
  assert.equal(resposta.structuredContent.inserted, 2)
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
