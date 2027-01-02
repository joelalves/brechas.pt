import { test } from 'node:test'
import assert from 'node:assert/strict'
import { amostra } from '../scripts/amostra.ts'
import { buscar } from '../src/data/mcp.ts'
import { filtrar, type Publicacao } from '../src/data/registro.ts'
import { lerCaminho, rotasTematicas } from '../src/data/rotas.ts'
import { prepararResultados } from '../src/server/resultados.ts'
import { listaSEO } from '../src/data/colecao.ts'
import { GET as rss } from '../src/pages/rss.xml.ts'

const base = 'https://registo.example.org'
function noticia(entidade: string, data: string, i = 0): Publicacao {
  return { ...amostra[0], entidade, data, id: 'teste-' + i, publicada: data + 'T09:30:00Z' }
}

test('nome e identificador exatos têm prioridade antes da paginação e do limite MCP', async () => {
  const proximas = Array.from({ length: 18 }, (_, i) => noticia('São Luís Norte ' + i, '2026-03-01', i))
  const exatas = [noticia('São Luís', '2025-02-01', 18), noticia('São Luís', '2024-01-01', 19)]
  const publicacoes = [...proximas, ...exatas]
  const p = new URLSearchParams({ q: 'sao luis' })
  const vista = prepararResultados({ publicacoes }, p)
  assert.deepEqual(vista.linhas, [...exatas, ...proximas.slice(0, 13)])
  assert.equal(vista.paginas, 2)
  assert.deepEqual(filtrar(publicacoes, new URLSearchParams('q=sao-luis')), exatas)
  assert.deepEqual(filtrar(publicacoes, new URLSearchParams('q=sao+luis&ordem=recentes')), publicacoes)
  assert.deepEqual(
    filtrar(publicacoes, new URLSearchParams('q=sao+luis&ordem=antigas')),
    publicacoes.toReversed(),
  )
  const catalogo = { base, fichas: async () => publicacoes }
  const r = await buscar({ q: 'SÃO LUÍS', limite: 1 }, catalogo)
  assert.equal(r.total, 20)
  assert.deepEqual(
    r.resultados.map((x) => x.id),
    ['teste-18'],
  )
  assert.equal(publicacoes[0], proximas[0])
})

test('casos, tipo e última divulgação respeitam o filtro antes de ordenar entidades', () => {
  const publicacoes = [
    { ...noticia('Exemplo', '2026-06-01', 0), tipo: 'Instituição' },
    noticia('Exemplo', '2025-12-01', 1),
    noticia('Outra', '2025-11-01', 2),
    noticia('Exemplo', '2025-01-01', 3),
  ]
  const p = new URLSearchParams('ano=2025&vista=empresas&ordem=antigas')
  const r = prepararResultados({ publicacoes }, p)
  assert.equal(r.grupos.get('Exemplo')!.length, 2)
  assert.deepEqual(
    r.resultado.map((f) => f.id),
    ['teste-2', 'teste-1'],
  )
  assert.equal(r.modos[2].lista.length, 0)
  assert.equal(r.modos[0].lista.length, 3)
  assert.deepEqual(prepararResultados({ publicacoes }, new URLSearchParams('q=exemplo&ano=2026')).resultado, [
    publicacoes[0],
  ])
})

test('o mapa limita cada tema às listas com resultados e omite vistas vazias', () => {
  const publicacoes = [
    { ...noticia('Exemplo', '2026-05-01', 1), tipo: 'Instituição' },
    noticia('Outra', '2025-04-01', 2),
  ]
  const caminhos = rotasTematicas(publicacoes)
  assert.ok(caminhos.includes('/instituicoes/2026'))
  assert.ok(caminhos.includes('/empresas/2025'))
  assert.ok(!caminhos.includes('/empresas/2026'))
  assert.ok(!caminhos.some((s) => s.includes('repetidas')))
  assert.equal(caminhos.length, new Set(caminhos).size)
  for (const caminho of caminhos) {
    const p = lerCaminho(new URL(caminho, base), publicacoes)!
    const r = prepararResultados({ publicacoes }, p)
    assert.ok(r.resultado.length > 0, caminho)
    assert.equal(r.colecao.rota, caminho)
    assert.equal(listaSEO(r.colecao, base)?.numberOfItems, r.resultado.length)
  }
  assert.deepEqual(rotasTematicas([]), [])
})

test('pesquisas livres e listas vazias não geram listas de SEO', () => {
  const publicacoes = [noticia('Empresa portuguesa', '2026-01-01')]
  for (const filtros of ['q=portuguesa', 'q=portuguesa&ano=2026', 'ano=1998', 'q=<script>']) {
    const { colecao } = prepararResultados({ publicacoes }, new URLSearchParams(filtros))
    assert.equal(colecao.indexar, false)
    assert.equal(listaSEO(colecao, base), undefined)
    assert.doesNotMatch(JSON.stringify(colecao), /portuguesa|script|1998/)
  }
})

test('a pesquisa parcial e o formulário sem JavaScript geram os mesmos metadados', () => {
  const publicacoes = [noticia('Empresa portuguesa', '2026-01-01')]
  const parcial = new URLSearchParams('ano=2026')
  const formulario = new URLSearchParams('vista=brechas&q=&ano=2026&mes=&dados=&regiao=&ordem=&coima=')
  const dados = prepararResultados({ publicacoes }, parcial).colecao
  assert.equal(dados.rota, '/brechas/2026')
  assert.deepEqual(prepararResultados({ publicacoes }, formulario).colecao, dados)
})

test('o RSS usa a entrada no registo, mesmo quando a divulgação é anterior', async () => {
  const publicacoes = [
    noticia('Divulgação recente', '2026-01-01', 0),
    { ...noticia('Entrada recente', '2024-01-01', 1), publicada: '2026-02-01T10:00:00Z' },
  ]
  const resposta = await rss({ url: new URL('/rss.xml', base), locals: { publicacoes } } as Parameters<
    typeof rss
  >[0])
  const xml = await resposta.text()
  assert.ok(xml.indexOf('Entrada recente') < xml.indexOf('Divulgação recente'))
  assert.match(xml, /<pubDate>Sun, 01 Feb 2026 10:00:00 GMT<\/pubDate>/)
})
