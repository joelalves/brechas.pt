import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { abrir } from '../src/server/db.ts'
import { analisar, canais } from '../src/server/fontes.ts'
import { canaisPistas, referencia, pistasPendentes, arquivarPista } from '../src/server/pistas.ts'
import { integrar } from '../src/server/recolha.ts'
import { criar, publicadas } from '../src/server/editorial.ts'
import { arquivo } from '../src/server/arquivo.ts'
import { validar, lerFicha } from '../src/data/registro.ts'

const [imediato, completo, rssHN, algolia] = canaisPistas
const agora = Date.parse('2026-12-29T13:00:00Z')
const rss = (...itens: string[]) => '<rss><channel>' + itens.join('') + '</channel></rss>'
const rf = (id: number, pais = '', title = 'CCDRC') =>
  '<item><title>' +
  title +
  '</title><link>https://ransomfeed.it/index.php?page=post_details&amp;id_post=' +
  id +
  '</link><pubDate>Tue, 29 Dec 2026 06:40:13 CET</pubDate><description><![CDATA[Claim. ' +
  (pais ? 'The target comes from <b>' + pais + '</b>.' : '') +
  '<img src="https://invalid.example/tracker"/>]]></description></item>'
const hn = (id: number, title: string, url = 'https://example.net/', host = 'news.ycombinator.com') =>
  '<item><title>' +
  title +
  '</title><link>' +
  url +
  '</link><pubDate>Tue, 29 Dec 2026 06:40:13 +0000</pubDate><comments>https://' +
  host +
  '/item?id=' +
  id +
  '</comments></item>'
test('catálogo do agente corresponde às origens consultadas e fica em simulação', () => {
  const data = JSON.parse(readFileSync(new URL('../docs/brechas-pt-fontes.json', import.meta.url), 'utf8'))
  assert.equal(data.execucao_automatica, false)
  assert.equal(data.modo, 'SIMULACAO')
  assert.deepEqual(
    data.fontes
      .filter((f: { configurada: boolean }) => f.configurada)
      .map((f: { url: string }) => f.url)
      .sort(),
    canais.map((c) => c.url).sort(),
  )
})
test('RansomFeed distingue países, tolera CET e verifica além das primeiras 250 entradas', () => {
  const r = analisar(
    completo,
    rss(
      ...Array.from({ length: 260 }, (_, i) => rf(i + 1, 'Spain', 'Portugal')),
      rf(41572, 'Portugal'),
      rf(10),
    ),
    agora,
  )
  assert.equal(r.lidas, 262)
  assert.deepEqual(
    r.pistas?.map((p) => p.id),
    ['rf-41572'],
  )
  assert.equal(r.pistas?.[0].data, '2026-12-29')
  assert.equal(r.selecionadas.length, 0)
  const r2 = analisar(
    imediato,
    rss(rf(41572), rf(5, '', 'exemplo.pt'), rf(6, '', 'exemplo.pt.invalid')),
    agora,
  )
  assert.deepEqual(
    r2.pistas?.map((p) => p.id),
    ['rf-41572', 'rf-5'],
  )
  const db = abrir(':memory:')
  try {
    assert.equal(integrar(db, [r2, r], 'manual', true).pistas, 1)
    assert.equal(publicadas(db).length, 0)
    assert.equal(pistasPendentes(db)[0].id, 'rf-41572')
    assert.equal(integrar(db, [r2, r], 'diária').pistas, 0)
    assert.equal(pistasPendentes(db).length, 0)
    assert.equal(publicadas(db).filter((p) => p.emInvestigacao).length, 1)
  } finally {
    db.close()
  }
})
test('Hacker News filtra o tema e a ligação local, valida a origem e ignora comentários e entradas antigas', () => {
  const h = analisar(
    rssHN,
    rss(
      hn(10, 'Data breach in Portugal'),
      hn(11, 'Banco português confirma fuga de dados'),
      hn(12, 'City hacked', 'https://municipio.pt/noticia'),
      hn(13, 'Data leak', 'https://example.pt.example.com/'),
      hn(14, 'Lisbon architecture'),
      hn(15, 'Data leak in Portuguese language course'),
      hn(16, 'Portugal ransomware', 'https://a.pt', 'news.ycombinator.com.example.com'),
      hn(17, 'Ask HN: Portugal ransomware'),
      hn(18, 'Data breach in Porto Alegre'),
      hn(19, 'Ransomware in Portugal mail@example.net'),
    ),
    agora,
  )
  assert.deepEqual(
    h.pistas?.map((p) => p.id),
    ['hn-10', 'hn-11', 'hn-12'],
  )
  assert.equal(h.selecionadas.length, 0)
  const story = {
    objectID: '10',
    title: 'Data breach in Portugal',
    created_at: '2026-12-22T13:00:00Z',
    _tags: ['story'],
  }
  const a = analisar(
    algolia,
    JSON.stringify({
      hits: [
        null,
        story,
        { ...story, objectID: '44', _tags: ['comment'] },
        { ...story, objectID: '45', created_at: '2026-11-01' },
        { ...story, objectID: '46', created_at: '2027-01-01' },
        { ...story, objectID: '47&x=3' },
      ],
    }),
    agora,
  )
  assert.deepEqual(
    a.pistas?.map((p) => p.id),
    ['hn-10'],
  )
  assert.throws(() => analisar(algolia, '{}', agora))
  assert.throws(() => analisar(rssHN, '<!DOCTYPE rss>' + rss(), agora))
  assert.equal(referencia('https://news.ycombinator.com/item?id=12&id=444'), undefined)
  assert.equal(referencia('https://bad@ransomfeed.it/index.php?page=post_details&id_post=9'), undefined)
  const db = abrir(':memory:')
  try {
    assert.deepEqual(pistasPendentes(db), [])
    assert.equal(integrar(db, [h, a], 'manual', true).pistas, 3)
    assert.equal(arquivarPista(db, 'hn-10'), true)
    assert.equal(integrar(db, [h, a], 'manual', true).pistas, 0)
    criar(db, { ...arquivo[0], fontes: ['https://news.ycombinator.com/item?id=12'] }, 'editor')
    assert.deepEqual(
      pistasPendentes(db).map((p) => p.id),
      ['hn-11'],
    )
  } finally {
    db.close()
  }
})
test('uma alegação tem estado próprio até existir confirmação editorial', () => {
  const flag = lerFicha(new URLSearchParams({ emInvestigacao: 'sim', certeza: 'Exposição por confirmar' }))
  assert.equal(flag.emInvestigacao, 'sim')
  const f = arquivo.find((f) => f.emInvestigacao)!
  assert.throws(() => validar({ ...f, certeza: 'Exposição confirmada' }))
  assert.doesNotThrow(() => validar(f))
})
