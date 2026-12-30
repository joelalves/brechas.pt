import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Resultado } from '../src/server/fontes.ts'
import { consultar, contar, porDominio, semPedido } from '../src/server/ligacoes.ts'
import { LogPedido } from '../src/server/logs.ts'

const criar = (id = 'F23'): Resultado => ({ id, nome: 'CNPD', lidas: 0, selecionadas: [], falhou: false })
const url = 'https://www.cnpd.pt/noticias/segredo?query=exemplo-privado'
const destino = { url, max: 64, signal: new AbortController().signal }

test('erros de rede ficam separados dos códigos HTTP e as mensagens de erro não saem para os logs', async (t) => {
  const codigos = [
    ['ENOTFOUND', 'dns'],
    ['ERR_TLS_CERT_ALTNAME_INVALID', 'tls'],
    ['ECONNREFUSED', 'ligacao_recusada'],
    ['UND_ERR_SOCKET', 'ligacao_interrompida'],
    ['UND_ERR_CONNECT_TIMEOUT', 'tempo_limite'],
    ['codigo-privado', 'rede'],
  ]
  const saida: string[] = []
  for (const metodo of ['warn', 'log', 'error'] as const)
    t.mock.method(console, metodo, (s: string) => saida.push(s))
  let code = ''
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('exemplo-privado', { cause: { code } })
  })
  const r = criar()
  for (const [codigo, motivo] of codigos) {
    code = codigo
    await consultar(r, 'seguimento', destino, () => assert.fail())
    const m = r.movimentos?.at(-1)
    assert.ok(m && 'operacao' in m)
    assert.equal(m.motivo, motivo)
    assert.equal(m.status, null)
    assert.equal(m.resposta_ms, null)
    assert.equal(m.dominio, 'www.cnpd.pt')
    assert.ok(m.duracao_ms >= 0)
  }
  assert.equal(r.incompletas, codigos.length)
  const log = new LogPedido('/api/recolher', 'POST')
  log.iniciarRecolha('horaria')
  log.contarFontes([r])
  log.concluir(503)
  assert.doesNotMatch(saida.join(' '), /exemplo-privado|codigo-privado|\/noticias\/|segredo|query=/)
  const dados = saida.map((l) => JSON.parse(l))
  assert.equal(dados.filter((l) => l.evento === 'recolha.ligacao').length, codigos.length)
  const agregado = dados.find((l) => l.evento === 'recolha.dominio')
  assert.equal(agregado.estado, 'falha')
  assert.equal(agregado.gravacao, 'nao_confirmada')
  assert.equal(agregado.falhas, codigos.length)
  assert.deepEqual(agregado.http, {})
})
test('uma resposta inválida, um redirecionamento bloqueado e um erro HTTP têm diagnósticos distintos', async (t) => {
  const r = criar()
  const respostas = [
    new Response('ok'),
    new Response('dados', { status: 307, headers: { location: 'https://externo.invalid/secreto' } }),
    new Response('falhou', { status: 429, headers: { 'content-type': 'application/octet-stream' } }),
    new Response('conteudo-reservado', {
      status: 200,
      headers: { 'content-type': 'application/octet-stream' },
    }),
    new Response('demasiado longo'.repeat(10)),
    new Response('sintaxe incorreta'),
  ]
  const consultas: string[] = []
  t.mock.method(globalThis, 'fetch', async (u: string, op: RequestInit) => {
    consultas.push(u)
    assert.equal(op.redirect, 'manual')
    return respostas.shift()
  })
  while (respostas.length)
    await consultar(r, 'artigo', destino, (corpo) => {
      if (corpo?.texto !== 'ok') throw Error('formato interno confidencial')
    })
  assert.deepEqual(consultas, Array(6).fill(url))
  const d = porDominio([r]).get('www.cnpd.pt')!
  assert.equal(d.estado, 'parcial')
  assert.equal(d.pedidos, 6)
  assert.equal(d.falhas, 5)
  assert.deepEqual(d.http, { 200: 4, 307: 1, 429: 1 })
  assert.deepEqual(d.motivos, { http_307: 1, http_429: 1, formato: 2, tamanho: 1 })
  assert.doesNotMatch(
    JSON.stringify(r.movimentos),
    /secreto|externo.invalid|conteudo-reservado|privado|confidencial/,
  )
})

test('agrega canais por domínio e separa respostas 304, artigos em cache e consultas adiadas', async (t) => {
  const a = criar(),
    b = criar('F24')
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 304 }))
  await Promise.all(
    [a, b].map((r) =>
      consultar(r, 'indice', { ...destino, etag: '"versao-privada"' }, (corpo) => assert.equal(corpo, null)),
    ),
  )
  semPedido(a, url, 'cache')
  semPedido(b, url, 'adiada')
  const mapa = porDominio([a, b])
  const d = mapa.get('www.cnpd.pt')!
  assert.equal(mapa.size, 1)
  assert.deepEqual(d.fontes, ['F23', 'F24'])
  assert.deepEqual(d.http, { 304: 2 })
  assert.equal(d.estado, 'inalterado')
  assert.equal(d.pedidos, 2)
  assert.equal(d.cache, 1)
  assert.equal(d.adiados, 1)
  assert.equal(d.falhas, 0)
  contar(mapa, 'atualizadas', [url, url + '2'])
  assert.equal(d.alteracoes.atualizadas, 1)
  assert.equal(porDominio([a, b]).get('www.cnpd.pt')?.alteracoes.atualizadas, 0)
  assert.doesNotMatch(JSON.stringify(d), /versao-privada/)
})
