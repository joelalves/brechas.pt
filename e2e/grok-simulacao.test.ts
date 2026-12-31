import assert from 'node:assert/strict'
import { test } from 'node:test'
import { esquemaGrok } from '../src/server/grok-pistas.ts'
import { receberPistas } from '../scripts/grok-dev/pistas.ts'

const nome = 'submeter_pistas_grok'
const atual = '2026-07-28'
const vazio = { source: 'grok', status: 'no_results', total_leads: 0, leads: [] }
const pista = {
  country: 'PT',
  title: 'Incidente fictício em Portugal',
  publication_date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' }),
  sources: [{ url: 'https://x.com/Exemplo/status/1900000000000000123' }],
  requires_editorial_validation: true,
}
const lote = { source: 'grok', status: 'success', total_leads: 1, leads: [pista] }
const chamar = (args: unknown) => ({ name: nome, arguments: args })

async function pedido(method: string, params: Record<string, unknown> = {}, novo = false) {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (novo) {
    headers.set('MCP-Protocol-Version', atual)
    headers.set('Mcp-Method', method)
    if (method === 'tools/call') headers.set('Mcp-Name', String(params.name))
    const _meta = {
      'io.modelcontextprotocol/protocolVersion': atual,
      'io.modelcontextprotocol/clientCapabilities': {},
    }
    params = { ...params, _meta }
  }
  const request = new Request('https://dev.example/mcp/teste', {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const eventos: string[] = []
  const resposta = await receberPistas(request, (evento) => eventos.push(evento.estado))
  assert.equal(resposta.status, 200)
  assert.equal(resposta.headers.get('cache-control'), 'no-store')
  const { result, error } = await resposta.json()
  return { result, error, eventos }
}

test('Grok DEV anuncia uma única ferramenta nos dois protocolos, sem alterar o esquema do Preview', async () => {
  const inicio = await pedido('initialize', { protocolVersion: '2025-11-25' })
  assert.equal(inicio.result.protocolVersion, '2025-11-25')
  assert.equal(inicio.result.serverInfo.name, 'brechas-pt-teste')
  const descoberta = await pedido('server/discover', {}, true)
  assert.deepEqual(descoberta.result.supportedVersions, [atual])
  assert.equal(descoberta.result.cacheScope, undefined)
  for (const novo of [false, true]) {
    const { result, eventos } = await pedido('tools/list', {}, novo)
    assert.deepEqual(eventos, [])
    assert.equal(result.tools.length, 1)
    const [ferramenta] = result.tools
    assert.equal(ferramenta.name, nome)
    assert.equal(ferramenta.annotations.readOnlyHint, false)
    assert.deepEqual(ferramenta.inputSchema.properties.dry_run, { type: 'boolean', default: true })
  }
  assert.deepEqual(esquemaGrok.properties?.dry_run, { type: 'boolean', default: true })
})

test('Grok DEV simula por omissão e calcula repetições só dentro do lote, sem guardar nem consultar fontes', async (t) => {
  const rede = t.mock.method(globalThis, 'fetch', () => assert.fail('Pedido de rede inesperado'))
  const outra = { ...pista, sources: [{ url: 'https://twitter.com/i/status/1900000000000000123' }] }
  const duplicado = { ...lote, total_leads: 2, leads: [pista, outra] }
  for (const novo of [false, true]) {
    const { result, eventos } = await pedido('tools/call', chamar(duplicado), novo)
    const dados = {
      environment: 'test',
      stage: 'dev',
      dry_run: true,
      received: 2,
      inserted: 0,
      duplicates: 1,
      unique_in_batch: 1,
      verified: false,
      read_back: null,
      published: 0,
    }
    assert.deepEqual(result.structuredContent, dados)
    assert.deepEqual(JSON.parse(result.content[0].text), dados)
    assert.deepEqual(eventos, ['fila_simulacao'])
    const seguinte = await pedido('tools/call', chamar({ ...lote, dry_run: true }), novo)
    assert.deepEqual(seguinte.result.structuredContent, { ...dados, received: 1, duplicates: 0 })
  }
  assert.equal(rede.mock.callCount(), 0)
  const semPistas = await pedido('tools/call', chamar(vazio))
  assert.deepEqual(semPistas.eventos, ['fila_simulacao'])
  assert.equal(semPistas.result.structuredContent.inserted, 0)
})

test('Grok DEV recusa lotes inválidos e ferramentas desconhecidas', async () => {
  for (const novo of [false, true]) {
    const invalida = await pedido('tools/call', chamar({ ...lote, dry_run: 'true' }), novo)
    assert.equal(invalida.result.isError, true)
    assert.doesNotMatch(JSON.stringify(invalida.result), /Incidente fictício|1900000000000000123/)
    assert.deepEqual(invalida.eventos, ['fila_invalida'])
    const desconhecida = await pedido('tools/call', { name: 'pesquisar_brechas', arguments: vazio }, novo)
    assert.equal(desconhecida.error.code, -32602)
    assert.deepEqual(desconhecida.eventos, [])
  }
})
