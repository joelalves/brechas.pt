import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arquivo } from '../src/server/arquivo.ts'
import type { Registo } from '../src/server/editorial.ts'
import { consultar } from '../src/server/ligacoes.ts'
import type { Resultado } from '../src/server/fontes.ts'
import { fontesAtivas, observar, urlIndice } from '../src/server/observacao.ts'
import { resumo } from '../src/server/provas.ts'

const jornal = fontesAtivas().find((f) => f.id === 'F50')!
const cinel = 'https://w3.cinel.pt/incidente-de-seguranca/'
const artigo = 'https://jornaleconomico.sapo.pt/noticias/comunicado-da-entidade/'
const antigo =
  'https://pgreg-porto.ministeriopublico.pt/destaque/corrupcao-violacao-do-dever-de-sigilo-condenacao-em-1-instancia-ministerio-publico-na'
const atual = antigo.replace('-1-instancia-', '-1a-instancia-')
const data = '2026-12-30T12:00:00Z'
function ficha(fonte: string): Registo {
  return {
    id: 'exemplo',
    versao: 1,
    estado: 'Publicada',
    publicada: data,
    atualizada: data,
    trabalho: { ...arquivo[0], entidade: 'Exemplo', data: data.slice(0, 10), fontes: [fonte] },
  }
}

const frase = 'A entidade divulgou um novo comunicado com esclarecimentos sobre o serviço.'
const medida = 'A infraestrutura foi migrada para um novo servidor.'
const ruido = 'O texto de navegação, publicidade, comentários e artigos relacionados deve ser ignorado.'

test('o seguimento do CINEL lê o artigo e as medidas em lista uma só vez na grelha com barra lateral', async (t) => {
  const html = `<header><nav><ul><li>Menu
    <div class="container sidebar-right site-content"><main><article><div class="entry-content">
    <p>${frase}</p><ul><li><p>${medida}</p></li></ul>
    <aside><p>${ruido}</p></aside><div class="comments"><p>${ruido}</p></div>
    <ul class="related"><li>${ruido}</li></ul>
    </div></article></main><p>${ruido}</p></div>`
  t.mock.method(globalThis, 'fetch', async () => new Response(html))
  const r = await observar([ficha(cinel)], new Map(), Date.parse(data), [])
  assert.equal(r.resultados[0].incompletas, undefined)
  assert.equal(r.leituras.length, 1)
  assert.equal(r.leituras[0].assinatura, resumo(frase + '. ' + medida))
})

test('o Jornal Económico com no-sidebar só admite o corpo editorial, sem publicidade ou páginas vazias', async (t) => {
  const pagina = (corpo: string) => `<body class="single-post no-sidebar"><article>
    <header><p>${ruido}</p></header><div class="single-post__article-body">
    <p class="banner__label">${ruido}</p><div hidden><p>${ruido}</p></div>
    <p aria-hidden="true">${ruido}</p><div class="paywall"><p>${ruido}</p></div>
    ${corpo}</div><div class="single-post__sidebar"><p>${ruido}</p></div></article></body>`
  const vazia = artigo + 'vazia/'
  const respostas = new Map([
    [urlIndice(jornal), '<a href="/noticias/economia/">Economia</a>'],
    [artigo, pagina('<p>' + frase + '</p>')],
    [vazia, pagina('')],
  ])
  t.mock.method(globalThis, 'fetch', async (url: string) => new Response(respostas.get(url)))
  const r = await observar([ficha(artigo), { ...ficha(vazia), id: 'outra' }], new Map(), Date.parse(data), [
    jornal,
  ])
  assert.equal(r.resultados[0].incompletas, 1)
  assert.equal(r.resultados[0].movimentos?.at(-1)?.estado, 'falha')
  assert.equal(r.leituras.filter((l) => l.assinatura === resumo(frase)).length, 1)
  assert.ok(!JSON.stringify(r).includes(ruido))
})

test('o comunicado do MP usa o URL canónico exato, sem seguir redirecionamentos ou reescrever outros destinos', async (t) => {
  const pedidos: string[] = []
  const outra = antigo + '-outra'
  const r: Resultado = { id: 'entidade', nome: 'Entidade', lidas: 0, selecionadas: [], falhou: false }
  t.mock.method(globalThis, 'fetch', async (url: string, op: RequestInit) => {
    pedidos.push(url)
    assert.equal(op.redirect, 'manual')
    if (url === atual) return new Response(frase)
    return new Response(null, { status: 301, headers: { location: 'https://externo.invalid/destino' } })
  })
  const op = { max: 1000, signal: new AbortController().signal }
  await consultar(r, 'seguimento', { ...op, url: antigo }, (corpo) => assert.equal(corpo?.texto, frase))
  await consultar(r, 'seguimento', { ...op, url: outra }, () => assert.fail())
  await consultar(r, 'artigo', { ...op, url: antigo }, () => assert.fail())
  assert.deepEqual(pedidos, [atual, outra, antigo])
  assert.deepEqual(
    r.movimentos?.map((m) => m.estado),
    ['ok', 'falha', 'falha'],
  )
  assert.equal(r.incompletas, 2)
  assert.ok(!JSON.stringify(r).includes('externo.invalid'))
})
