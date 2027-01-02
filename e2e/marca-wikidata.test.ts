import { test } from 'node:test'
import assert from 'node:assert/strict'
import { marcaWikidata } from '../src/server/marca-wikidata.ts'

const thumb =
  'https://upload.wikimedia.org/wikipedia/commons/thumb/2/27/Empresa_PT.svg/120px-Empresa_PT.svg.png'
const nome = 'Empresa Portuguesa'
const pesquisa = { id: 'Q123', label: nome }
const d = (value: unknown) => ({ rank: 'normal', mainsnak: { datavalue: { value } } })
const pais = d({ id: 'Q45' })
const logo = d('Empresa PT.svg')
const dados = (claims: object, nomeItem = nome) => ({
  entities: { Q123: { labels: { pt: { value: nomeItem } }, claims } },
})
const miniatura = (thumburl: string) => ({ query: { pages: [{ imageinfo: [{ thumburl }] }] } })
function simular(respostas: unknown[]) {
  const pedidos: URL[] = []
  const resultado = marcaWikidata('EMPRESA   Portuguêsa', async (url) => {
    pedidos.push(new URL(url))
    assert.ok(respostas.length)
    return respostas.shift()
  })
  return { pedidos, resultado }
}
const encontrados = { search: [pesquisa, { id: 'Q42', label: nome + ' SA' }] }
const item = dados({ P17: [pais], P154: [logo] })

test('nome completo inequívoco, país português e símbolo atual permitem pedir a miniatura raster', async () => {
  const { pedidos, resultado } = simular([
    encontrados,
    dados({
      P495: [pais],
      P154: [
        { ...d('Velha.svg'), qualifiers: { P582: [{}] } },
        { ...d('Errada.svg'), rank: 'deprecated' },
        logo,
      ],
    }),
    miniatura(thumb),
  ])
  assert.equal(await resultado, thumb)
  assert.deepEqual(
    pedidos.map((u) => u.origin),
    ['https://www.wikidata.org', 'https://www.wikidata.org', 'https://commons.wikimedia.org'],
  )
  assert.deepEqual(
    pedidos.map((u) => u.searchParams.get('action')),
    ['wbsearchentities', 'wbgetentities', 'query'],
  )
  assert.equal(pedidos[1].searchParams.get('ids'), 'Q123')
  assert.equal(pedidos[2].searchParams.get('titles'), 'File:Empresa PT.svg')
  assert.equal(pedidos[2].searchParams.get('iiurlwidth'), '120')
})

test('uma marca internacional precisa do domínio oficial exato nas fontes públicas', async () => {
  for (const [site, aceite] of [
    ['https://www.exemplo.pt/inicio', true],
    ['https://exemplo.pt.impostor.net/', false],
    ['https://outro.pt@exemplo.pt/', false],
    ['http://exemplo.pt/', false],
    ['https://exemplo.pt:8080/', false],
  ] as const) {
    const respostas = [
      encontrados,
      dados({ P17: [d({ id: 'Q29' })], P856: [d(site)], P154: [logo] }),
      miniatura(thumb),
    ]
    const resultado = await marcaWikidata(nome + ' Portugal', async () => respostas.shift(), ['exemplo.pt'])
    assert.equal(resultado, aceite ? thumb : undefined)
  }
})

test('rejeita homónimos, semelhanças, nomes divergentes, país incerto ou marca ambígua', async () => {
  for (const respostas of [
    [{ search: [pesquisa, { ...pesquisa, id: 'Q8' }] }],
    [{ search: [{ ...pesquisa, label: nome + ' SA' }] }],
    [encontrados, dados({ P17: [pais], P154: [logo] }, nome + ' SA')],
    [encontrados, dados({ P17: [d({ id: 'Q29' })], P154: [logo] })],
    [encontrados, dados({ P154: [logo] })],
    [encontrados, dados({ P17: [pais], P154: [logo, d('Nova.png')] })],
    [encontrados, dados({ P17: [pais], P154: [d('A|File:B.svg')] })],
  ])
    assert.equal(await simular(respostas).resultado, undefined)
})

test('rejeita origens, caminhos, ficheiros e formatos inesperados e propaga falhas da API', async () => {
  for (const u of [
    thumb.replace('.org/', '.org.exemplo.net/'),
    thumb.replace('https:', 'http:'),
    thumb.replace('/Empresa_PT.svg/', '/Outra.svg/'),
    thumb.replace('.png', '.svg'),
    thumb + '?url=https://outro.pt',
  ])
    assert.equal(await simular([encontrados, item, miniatura(u)]).resultado, undefined)
  await assert.rejects(simular([{ error: { code: 'maxlag' } }]).resultado, /catálogo/)
})
