import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { fontesAtivas, observar, urlIndice, type Leitura } from '../src/server/observacao.ts'
import { abrir } from '../src/server/db.ts'
import { guardarPistas, pistasPendentes } from '../src/server/pistas.ts'
import { lerXml } from '../src/server/fontes.ts'

const agora = Date.parse('2026-12-30T19:00:00Z')
const hora = 3600000
const data = '2026-12-29'
const ativas = fontesAtivas()
const fonte = (id: string) => ativas.find((f) => f.id === id)!
const indice = (id: string) => urlIndice(fonte(id))
const rss = (texto: string) => '<rss><channel>' + texto + '</channel></rss>'
const item = (url: string, titulo: string, descricao: string, dia = data) =>
  `<item><title>` +
  titulo +
  `</title><link>` +
  url +
  `</link><description><![CDATA[` +
  descricao +
  `]]></description><pubDate>` +
  dia +
  `</pubDate></item>`
const guardar = (leituras: Leitura[]) => new Map(leituras.map((l) => [l.chave, l]))
function rede(t: TestContext, responder: (url: string) => Response) {
  const pedidos: string[] = []
  t.mock.method(globalThis, 'fetch', async (u: string, o: RequestInit) => {
    pedidos.push(u)
    if (o.redirect !== 'manual') throw Error('Redirecionamentos bloqueados')
    return responder(u)
  })
  return pedidos
}

test('os nove canais permanecem ativos e os endereços de leitura também são validados', () => {
  const ids = ['F31', 'F43', 'F45', 'F48', 'F51', 'F52', 'F53', 'F57', 'F66']
  assert.equal(new Set(ids.map(indice)).size, 9)
  for (const u of ['http://www.exemplo.pt/feed', 'https://127.0.0.1/admin', 'https://a:b@www.exemplo.pt/rss'])
    assert.throws(() => fontesAtivas([{ ...fonte('F45'), indice: u }]))
  assert.throws(() => fontesAtivas([fonte('F43'), { ...fonte('F45'), indice: indice('F43') }]))
  for (const tipo of ['Atom', 'Sitemap', 'RSS'] as const) {
    assert.throws(() => lerXml('<!DOCTYPE feed><feed/>', tipo))
    assert.throws(() => lerXml('<html>Desafio</html>', tipo))
  }
})

test('Público, Europol e Cyber Breaches só geram pistas do editor e com o nexo exigido', async (t) => {
  const publico = 'https://www.publico.pt/2026/12/29/enter/noticia/exemplo'
  const europol = 'https://www.europol.europa.eu/media-press/newsroom/news/exemplo'
  const cyber = 'https://www.cyberbreaches.org/en/incidents/exemplo'
  const respostas = new Map([
    [
      indice('F45'),
      rss(
        item(publico, 'Alerta', 'Fuga de dados').repeat(2) +
          item('https://outro.pt/2026/12/29/exemplo', 'Dados pessoais', '') +
          item(publico + '-2', 'Fuga de dados', '', '2021-12-10'),
      ),
    ],
    [
      indice('F43'),
      rss(
        item(europol, 'Data breach', 'Portuguese companies', '') +
          item(europol + '-be', 'Ransomware', 'Belgium', ''),
      ),
    ],
    [
      indice('F57'),
      rss(item(cyber, 'Ransomware', 'Portugal') + item(cyber + '-be', 'Ransomware', 'Belgium')),
    ],
  ])
  const pedidos = rede(t, (u) => new Response(respostas.get(u)))
  const r = await observar([], new Map(), agora, ['F45', 'F43', 'F57'].map(fonte))
  assert.deepEqual(pedidos, [...respostas.keys()])
  assert.deepEqual(
    r.resultados.flatMap((x) => x.pistas?.map((p) => p.fonte)),
    [publico, europol, cyber],
  )
  assert.match(r.resultados[1].pistas![0].titulo, /por confirmar/)
  assert.equal(r.revisoes.length, 0)
})

test('o JN só admite o identificador do canal oficial e vídeos válidos, sem abrir links', async (t) => {
  const entrada = (canal: string, video: string) =>
    `<entry><title>Ciberataque em Portugal</title><published>2026-12-28T15:00:00Z</published><yt:channelId>` +
    canal +
    `</yt:channelId><yt:videoId>` +
    video +
    `</yt:videoId><link href="https://outro.pt/falso"/></entry>`
  const canal = 'UCC2GLQomQYmICHdIRxOK5hQ'
  const pedidos = rede(
    t,
    () =>
      new Response(
        '<feed>' +
          entrada(canal, 'V1234567890') +
          entrada('outro', 'V1234567891') +
          entrada(canal, '../falso') +
          '</feed>',
      ),
  )
  const r = await observar([], new Map(), agora, [fonte('F48')])
  assert.deepEqual(pedidos, [indice('F48')])
  assert.deepEqual(
    r.resultados[0].pistas?.map((p) => p.fonte),
    ['https://www.youtube.com/watch?v=V1234567890'],
  )
  assert.equal(r.revisoes.length, 0)
})

test('o CNCS pode ter mais de 250 entradas antigas antes do comunicado relevante', async (t) => {
  const url = 'https://dyn.cncs.gov.pt/pt/detalhe/art/1234/aviso'
  const aviso = 'O alerta sobre ciberataques a empresas em Portugal ainda está a ser investigado.'
  const canal = rss(
    item(url, 'Arquivo', aviso, '2021-01-01').repeat(251) +
      item(url, 'Nota do CNCS', '<p>' + aviso + '</p>') +
      item('https://outro.pt/pt/detalhe/art/1234/aviso', 'Alerta', aviso),
  )
  const pedidos = rede(t, () => new Response(canal))
  const r = await observar([], new Map(), agora, [fonte('F66')])
  assert.deepEqual(pedidos, [indice('F66')])
  assert.equal(r.resultados[0].lidas, 253)
  assert.deepEqual(
    r.resultados[0].pistas?.map((p) => p.fonte),
    [url],
  )
  assert.equal(r.revisoes.length, 0)
  assert.ok(!JSON.stringify(r).includes(aviso))
})

test('cada RTP usa o endereço atual. O mapa da IT Insight só admite notícias do editor', async (t) => {
  assert.equal(indice('F52'), 'https://madeira.rtp.pt/')
  assert.equal(indice('F53'), 'https://acores.rtp.pt/')
  const mapa = { ...fonte('F51'), indice: 'https://www.itinsight.pt/sitemap-news.xml', formato: 'Sitemap' }
  const noticia = (u: string) =>
    '<url><loc>' +
    u +
    '</loc><news:news><news:publication_date>' +
    data +
    '</news:publication_date><news:title>Ciberataques em Portugal</news:title></news:news></url>'
  const artigo = 'https://www.itinsight.pt/news/artigo'
  const pedidos = rede(t, (u) => {
    if (u === mapa.indice)
      return new Response(
        '<urlset>' + noticia(artigo) + noticia('https://outro.pt/news/artigo') + '</urlset>',
      )
    if (u === artigo) return new Response(null, { status: 403 })
    if (u.endsWith('/noticias/artigo'))
      return new Response(
        '<article><span>29 dez, 2026, 11:35</span><p>A entidade ainda não esclareceu a natureza deste incidente de segurança.</p></article>',
      )
    return new Response('<a href="/noticias/artigo">Ciberataque em Portugal</a>')
  })
  const r = await observar([], new Map(), agora, [mapa, fonte('F52'), fonte('F53')])
  assert.equal(pedidos.length, 6)
  assert.ok(!pedidos.some((u) => u.includes('outro.pt')))
  assert.equal(r.resultados[0].incompletas, 1)
  assert.equal(r.resultados[0].pistas?.[0].fonte, artigo)
  assert.equal(r.resultados[1].pistas?.[0].data, data)
  assert.equal(r.resultados[2].pistas?.[0].fonte, indice('F53') + 'noticias/artigo')
  assert.equal(r.revisoes.length, 0)
})

test('o TC deduplica as tabelas, limita leituras e avança mesmo com falhas', async (t) => {
  const tabela = Array.from(
    { length: 6 },
    (_, i) => '<a href="2026100' + i + '.html" title="Acórdão de 29.12.2026">100' + i + '/26</a>',
  ).join('')
  const pedidos = rede(t, (u) => {
    if (u === indice('F31')) return new Response(tabela.repeat(2))
    if (u.endsWith('0.html')) return new Response(null, { status: 503 })
    return new Response(
      '<p>Texto judicial reservado à filtragem local sobre uma decisão da CNPD relativa ao RGPD.</p>',
    )
  })
  const a = await observar([], new Map(), agora, [fonte('F31')])
  assert.equal(a.resultados[0].lidas, 6)
  assert.equal(a.resultados[0].pistas?.length, 3)
  assert.equal(pedidos.length, 5)
  assert.ok(!JSON.stringify(a).includes('Texto judicial'))
  const b = await observar([], guardar(a.leituras), agora + 2 * hora, [fonte('F31')])
  assert.equal(b.resultados[0].pistas?.length, 2)
  assert.equal(new Set(pedidos).size, 7)
  assert.equal(a.revisoes.length + b.revisoes.length, 0)
})

test('um 429 pausa o domínio entre rondas, inclusive manuais, e retoma sem repetir o pedido', async (t) => {
  let vez = 0
  const pedidos = rede(t, () =>
    ++vez === 1
      ? new Response(null, { status: 429, headers: { 'retry-after': '14400' } })
      : new Response(rss('')),
  )
  const a = await observar([], new Map(), agora, [fonte('F57')])
  assert.equal(a.resultados[0].falha, 'http_429')
  const cache = guardar(a.leituras)
  const b = await observar([], cache, agora + 2 * hora, [fonte('F57')], { manual: true })
  assert.equal(b.resultados[0].falha, 'pausa_429')
  assert.equal(b.resultados[0].movimentos?.[0].estado, 'adiada')
  assert.equal(pedidos.length, 1)
  const c = await observar([], cache, agora + 4 * hora, [fonte('F57')])
  assert.equal(c.resultados[0].falhou, false)
  assert.equal(pedidos.length, 2)
})

test('o limite de um artigo aplica-se ao domínio e não afeta outros editores', async (t) => {
  const pedidos = rede(t, (u) =>
    u.endsWith('/noticias/artigo')
      ? new Response(null, { status: 429, headers: { 'retry-after': '21600' } })
      : new Response(
          u === indice('F52')
            ? '<a href="/noticias/artigo">Ciberataque em Portugal</a>'
            : '<a href="/">Início</a>',
        ),
  )
  const a = await observar([], new Map(), agora, [fonte('F52')])
  const b = await observar([], guardar(a.leituras), agora + 2 * hora, [fonte('F52'), fonte('F53')], {
    fila: a.fila,
  })
  assert.equal(b.resultados[0].falha, 'pausa_429')
  assert.equal(b.resultados[1].falhou, false)
  assert.deepEqual(pedidos, [indice('F52'), indice('F52') + 'noticias/artigo', indice('F53')])
  assert.equal(b.fila.length, 1)
})

test('os vídeos de reserva são privados e não ocultam falhas dos canais escritos', async (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const pedidos = rede(t, (u) => {
    if (u === indice('F51')) return new Response(null, { status: 403 })
    if (u === indice('F66')) throw Object.assign(new Error('ligação'), { code: 'ECONNRESET' })
    const canal = new URL(u).searchParams.get('channel_id')
    const video = u === fonte('F51').videos ? 'V1234567890' : 'V1234567891'
    return new Response(
      '<feed><entry><title>Ciberataque em Portugal</title><published>2026-12-29</published><yt:channelId>' +
        canal +
        '</yt:channelId><yt:videoId>' +
        video +
        '</yt:videoId></entry></feed>',
    )
  })
  const r = await observar([], new Map(), agora, ['F51', 'F66'].map(fonte))
  assert.deepEqual(pedidos, [
    indice('F51'),
    indice('F66'),
    indice('F66'),
    fonte('F51').videos,
    fonte('F66').videos,
  ])
  assert.deepEqual(
    r.resultados.map((x) => x.falha),
    ['http_403', 'ligacao_interrompida'],
  )
  assert.ok(r.resultados.every((x) => x.falhou && x.apenasVideos && x.lidas === 1))
  assert.equal(r.revisoes.length, 0)
  assert.equal(guardarPistas(db, r.resultados), 2)
  assert.equal(guardarPistas(db, r.resultados), 0)
  assert.ok(pistasPendentes(db).every((p) => p.fonte.startsWith('https://www.youtube.com/watch?v=')))
})

test('após um corte o CNCS repete uma vez, sem abrir os vídeos se o RSS recuperar', async (t) => {
  let vez = 0
  const pedidos = rede(t, () => {
    if (!vez++) throw Object.assign(new Error('corte'), { code: 'ECONNRESET' })
    return new Response(rss(''))
  })
  const r = await observar([], new Map(), agora, [fonte('F66')])
  assert.deepEqual(pedidos, [indice('F66'), indice('F66')])
  assert.equal(r.resultados[0].falhou, false)
  assert.equal(r.resultados[0].falha, undefined)
  assert.deepEqual(
    r.resultados[0].movimentos?.map((m) => m.estado),
    ['falha', 'ok'],
  )
})
test('não usa vídeos em resposta a 429 nem aceita links de canais externos ao catálogo', async (t) => {
  assert.throws(() =>
    fontesAtivas([{ ...fonte('F66'), indice: indice('F66'), videos: 'https://outro.pt/feeds/videos.xml' }]),
  )
  const pedidos = rede(t, () => new Response(null, { status: 429 }))
  const r = await observar([], new Map(), agora, [fonte('F66')])
  assert.deepEqual(pedidos, [indice('F66')])
  assert.equal(r.resultados[0].falha, 'http_429')
})

test('uma espera de dez horas às 23h atravessa a noite e a referência regressa às 09h', async (t) => {
  const noite = Date.parse('2026-12-30T23:00:00Z')
  let artigos = 0
  const pedidos = rede(t, (url) => {
    if (url.endsWith('/noticias/artigo')) {
      artigos++
      return artigos === 1
        ? new Response(null, { status: 429, headers: { 'retry-after': '36000' } })
        : new Response('<article>Sem novidades.</article>')
    }
    return new Response(
      artigos ? '<a href="/">Início</a>' : '<a href="/noticias/artigo">Ciberataque em Portugal</a>',
    )
  })
  const canais = [fonte('F52')]
  const a = await observar([], new Map(), noite, canais)
  const cache = guardar(a.leituras)
  const b = await observar([], cache, noite + 8 * hora, canais, { fila: a.fila })
  assert.equal(b.resultados[0].falha, 'pausa_429')
  assert.equal(b.fila.length, 1)
  assert.equal(pedidos.length, 2)
  await observar([], new Map([...cache, ...guardar(b.leituras)]), noite + 10 * hora, canais, { fila: b.fila })
  assert.equal(artigos, 2)
  assert.equal(pedidos.length, 4)
})
