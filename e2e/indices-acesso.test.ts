import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { fontesAtivas, observar, urlIndice } from '../src/server/observacao.ts'

const agora = Date.parse('2026-12-30T19:00:00Z')
const fonte = (id: string) => fontesAtivas().find((x) => x.id === id)!
const tc = fonte('F31')
const [serie1, serie2] = tc.indicesReserva!
const rede = (t: TestContext, ler: (url: string) => Response) => {
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (u: string, o: RequestInit) => {
    urls.push(u)
    assert.equal(o.redirect, 'manual')
    return ler(u)
  })
  return urls
}
const rss = (itens: string) => '<rss><channel>' + itens + '</channel></rss>'
const dr = 'https://diariodarepublica.pt/dr/detalhe/acordao/1008-2026-1208241715'
const item = (
  link = dr,
  texto = 'Tribunal Constitucional · referência ao RGPD e texto privado',
  data = '2026-12-30',
) =>
  '<item><title>Acórdão n.º 1008/2026  -  Diário da República n.º 251/2026, Série II de ' +
  data +
  '</title>' +
  '<description type="html"><![CDATA[' +
  texto +
  ']]></description><link><![CDATA[' +
  link +
  ']]></link></item>'

test('apenas os índices oficiais do TC constantes do catálogo podem ser usados', () => {
  assert.equal(serie1, 'https://files.diariodarepublica.pt/rss/serie1-html.xml')
  assert.equal(serie2, 'https://files.diariodarepublica.pt/rss/serie2%26parte%3Dd-html.xml')
  assert.throws(() => fontesAtivas([{ ...tc, indicesReserva: [serie1 + '?extra=1'] }]))
  assert.throws(() => fontesAtivas([{ ...tc, indicesReserva: [serie2, serie2] }]))
  assert.throws(() => fontesAtivas([{ ...fonte('F51'), indicesReserva: [serie1] }]))
  assert.deepEqual(fontesAtivas([{ ...tc, ativa: false }]), [])
})
test('TC em falha usa apenas os sumários do TC e identifica a cobertura parcial sem texto judicial nem IA', async (t) => {
  const acordao1 = dr.replace('/acordao/', '/acordao-tribunal-constitucional/').replace('1008-', '1018-')
  const urls = rede(t, (u) => {
    if (u === urlIndice(tc)) throw Object.assign(Error('recusada'), { code: 'ECONNREFUSED' })
    if (u === serie1)
      return new Response(
        rss(
          item(acordao1, 'Decide sobre a proteção de dados')
            .replace('Acórdão n.º 1008', 'Acórdão do Tribunal Constitucional n.º 1018')
            .replace('Série II', 'Série I'),
        ),
      )
    if (u === serie2)
      return new Response(
        rss(
          item() +
            item() +
            item(dr.replace('1008-', '1046-')) +
            item(dr + '?externo=1') +
            item(dr.replace('diariodarepublica.pt', 'diariodarepublica.pt.exemplo.pt')) +
            item(dr, 'Supremo Tribunal de Justiça · Acórdão sobre proteção de dados') +
            item(dr, 'Tribunal Constitucional · RGPD', '2027-01-03') +
            item(dr, 'Tribunal Constitucional · RGPD', '2025-01-01') +
            item(dr.replace('1208241715', '12345'), 'Tribunal Constitucional · contas das eleições'),
        ),
      )
    throw Error('Acesso fora de âmbito')
  })
  const a = await observar([], new Map(), agora, [tc], {
    ia: { token: 'teste' },
    pistas: { pendentes: [], arquivadas: new Set() },
  })
  const r = a.resultados[0]
  assert.deepEqual(urls, [urlIndice(tc), serie1, serie2])
  assert.equal(r.falha, 'ligacao_recusada')
  assert.equal(r.falhou, true)
  assert.equal(r.indicesDiario, 2)
  assert.deepEqual(
    r.pistas?.map((p) => p.fonte),
    [acordao1, dr],
  )
  assert.equal(r.pistas?.[1].data, '2026-12-30')
  assert.ok(!JSON.stringify(a).includes('texto privado'))
  assert.equal(a.revisoes.length, 0)
  assert.equal(a.ia?.pedidos, 0)
  assert.deepEqual(
    r.movimentos?.map((m) => ('operacao' in m ? m.entradas : undefined)),
    [undefined, 1, 3],
  )
})

test('um 429 do Diário da República pausa ambos os RSS sem ocultar a recusa da origem', async (t) => {
  const urls = rede(t, (u) => {
    if (u === urlIndice(tc)) throw Object.assign(Error('recusada'), { code: 'ECONNREFUSED' })
    return new Response(null, { status: 429, headers: { 'retry-after': '14400' } })
  })
  const a = await observar([], new Map(), agora, [tc])
  const b = await observar([], new Map(a.leituras.map((c) => [c.chave, c])), agora + 7200000, [tc])
  assert.deepEqual(urls, [urlIndice(tc), serie1, urlIndice(tc)])
  assert.equal(a.resultados[0].falha, 'ligacao_recusada')
  assert.equal(b.resultados[0].indicesDiario, undefined)
})

test('não usa índices de contingência após 429 do TC', async (t) => {
  const urls = rede(t, () => new Response(null, { status: 429 }))
  await observar([], new Map(), agora, [tc])
  assert.deepEqual(urls, [urlIndice(tc)])
})
test('o RSS da IT Insight filtra por título ou resumo e não segue links externos', async (t) => {
  const canal = fonte('F51')
  assert.equal(canal.formato, 'RSS')
  assert.equal(urlIndice(canal), 'https://www.itinsight.pt/news/rss')
  const link = 'https://www.itinsight.pt/news/seguranca/incidente'
  const noticia = (u: string) =>
    '<item><title>Comunicado em Portugal</title><link>' +
    u +
    '</link>' +
    '<description><![CDATA[ Ciberataque em Portugal ]]></description><pubDate>Wed, 30 Dec 2026 11:30:00 +0000</pubDate></item>'
  const urls = rede(t, (u) =>
    u === link
      ? new Response(null, { status: 403 })
      : new Response(rss(noticia(link) + noticia('https://outro.pt/news/artigo'))),
  )
  const {
    resultados: [r],
  } = await observar([], new Map(), agora, [canal])
  assert.deepEqual(urls, [urlIndice(canal), link])
  assert.equal(r.lidas, 2)
  assert.equal(r.falhou, false)
  assert.equal(r.incompletas, 1)
  assert.equal(r.pistas?.[0].fonte, link)
})
test('uma expiração transitória do RSS do CNCS permite uma única repetição', async (t) => {
  const cncs = fonte('F66')
  let primeira = true
  const urls = rede(t, () => {
    if (primeira) {
      primeira = false
      throw new DOMException('expirou', 'TimeoutError')
    }
    return new Response(rss(''))
  })
  const {
    resultados: [r],
  } = await observar([], new Map(), agora, [cncs])
  assert.deepEqual(urls, [urlIndice(cncs), urlIndice(cncs)])
  assert.equal(r.falhou, false)
  assert.deepEqual(
    r.movimentos?.map((m) => m.estado),
    ['falha', 'ok'],
  )
})

test('uma série inválida não impede a seguinte e não aumenta a cobertura do TC', async (t) => {
  const urls = rede(t, (u) => {
    if (u === urlIndice(tc)) throw Object.assign(Error('recusada'), { code: 'ECONNREFUSED' })
    if (u === serie1) return new Response('<html>Página indisponível</html>')
    return new Response(rss(item()))
  })
  const {
    resultados: [r],
  } = await observar([], new Map(), agora, [tc])
  assert.deepEqual(urls, [urlIndice(tc), serie1, serie2])
  assert.equal(r.falha, 'ligacao_recusada')
  assert.equal(r.indicesDiario, 1)
  assert.equal(r.lidas, 1)
  assert.deepEqual(
    r.pistas?.map((p) => p.fonte),
    [dr],
  )
  assert.deepEqual(
    r.movimentos?.map((m) => m.estado),
    ['falha', 'falha', 'ok'],
  )
})
