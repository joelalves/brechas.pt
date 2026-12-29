import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { arquivo, edicao } from '../src/server/arquivo.ts'
import { serieAnual } from '../src/data/indicadores.ts'
import { validar, identificador } from '../src/data/registro.ts'
import { abrir } from '../src/server/db.ts'
import { alterar, criar, obter, publicadas, historico } from '../src/server/editorial.ts'
import { atualizarArquivo, integrar } from '../src/server/recolha.ts'
import { analisar, canais } from '../src/server/fontes.ts'

test('arquivo português com referências distintas e cobertura anual desde 2020', () => {
  const urls = new Set<string>()
  const ids = new Set<string>()
  for (const ficha of arquivo) {
    validar(ficha)
    const chave = identificador(ficha.entidade) + '-' + ficha.data
    assert.ok(!ids.has(chave))
    ids.add(chave)
    for (const url of ficha.fontes) {
      const base = url.split('#')[0]
      assert.ok(!urls.has(base), url)
      urls.add(base)
    }
  }
  assert.deepEqual(
    [...new Set(arquivo.map((f) => f.data.slice(0, 4)))],
    ['2020', '2021', '2022', '2023', '2024', '2025', '2026'],
  )
})

test('migração da base anterior é repetível e preserva rascunhos, correções e retiradas', () => {
  const db = abrir(':memory:')
  try {
    assert.equal(atualizarArquivo(db), 0)
    const id = criar(db, { ...arquivo[0], entidade: 'Rascunho privado' }, 'editor')
    db.exec(`CREATE TABLE origens (chave TEXT PRIMARY KEY, ficha TEXT NOT NULL REFERENCES fichas(id)) STRICT`)
    const antes = db.serialize()
    assert.equal(atualizarArquivo(db), arquivo.length - 1)
    assert.equal(obter(db, id)?.estado, 'Rascunho')
    const fichas = publicadas(db)
    assert.ok(fichas.every((f) => f.automatica && f.publicada === edicao && !f.revista))
    assert.ok(!fichas.some((f) => f.fontes.includes(arquivo[0].fontes[0])))
    db.deserialize(antes)
    assert.equal(atualizarArquivo(db), arquivo.length - 1)
    assert.deepEqual(publicadas(db), fichas)
    const [f, g] = fichas
    alterar(db, f.id, 1, 'editor', { acao: 'retirar', motivo: 'Teste de retirada' })
    alterar(db, g.id, 1, 'editor', {
      acao: 'corrigir',
      conferido: true,
      ficha: { ...obter(db, g.id)!.trabalho, titulo: 'Revista' },
    })
    const r = integrar(
      db,
      [{ nome: 'teste', lidas: arquivo.length, falhou: false, selecionadas: arquivo }],
      'diária',
    )
    assert.equal(r.publicadas, 0)
    assert.equal(atualizarArquivo(db), 0)
    assert.equal(publicadas(db).length, arquivo.length - 2)
    assert.ok(!publicadas(db).some((x) => x.id === f.id))
    assert.equal(publicadas(db).find((x) => x.id === g.id)?.titulo, 'Revista')
    assert.equal(historico(db, g.id).length, 2)
  } finally {
    db.close()
  }
})

test('um incidente só conta no ano exato de ocorrência e uma única vez por divulgação', () => {
  const ficha = {
    ...arquivo[0],
    id: 'a',
    publicada: edicao,
    data: '2022-05-10',
    incidente: '2020-03-20',
    automatica: true,
  }
  const lista = [
    ficha,
    { ...ficha, id: 'b', incidente: undefined, certeza: 'Alcance em análise', automatica: false },
  ]
  const serie = serieAnual(lista, 2022)
  assert.deepEqual(
    serie.map((x) => x.divulgacoes),
    [0, 0, 2],
  )
  assert.deepEqual(
    serie.map((x) => x.incidentes_por_ano_de_ocorrencia),
    [1, 0, 0],
  )
  assert.equal(serie[2].divulgacoes_sem_data_de_incidente, 1)
  assert.equal(serie[2].fichas_por_validar, 1)
  assert.equal(serie[2].confirmadas, 1)
  assert.equal(serie[2].em_analise, 1)
  assert.equal(serie[2].referencias, 1)
  for (const x of serie) assert.equal(x.confirmadas + x.em_analise + x.por_confirmar, x.divulgacoes)
})

test('os novos canais só aceitam artigos locais, recentes e do próprio domínio', () => {
  const agora = Date.parse('2026-12-29T15:00:00Z')
  const artigo = (link: string, titulo: string) =>
    '<item><title>' +
    titulo +
    '</title><link>' +
    link +
    '</link><pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate></item>'
  const titulo = 'Ciberataque aos SMAS de Sintra expõe dados pessoais de clientes'
  const novos = canais.filter((c) =>
    ['Cidadãos pela Cibersegurança', 'Cibersegurança.pt', 'ECO · Proteção de dados', 'TugaTech'].includes(
      c.nome,
    ),
  )
  assert.equal(novos.length, 4)
  for (const fonte of novos) {
    const url = new URL(fonte.prefixo + '26/12/28/incidente/', fonte.url).href
    const corpo =
      '<rss><channel>' +
      artigo(url, titulo) +
      artigo('https://example.net/noticia-externa', titulo) +
      artigo(url, 'Vimágua não confirma fuga de dados pessoais') +
      '</channel></rss>'
    const r = analisar(fonte, corpo, agora)
    assert.equal(r.selecionadas.length, 1, fonte.nome)
    assert.equal(r.selecionadas[0].entidade, 'SMAS de Sintra')
    assert.equal(r.selecionadas[0].certeza, 'Alcance em análise')
    assert.equal(analisar(fonte, corpo, agora + 31 * 86400000).selecionadas.length, 0)
  }
})

test('a medição de visitas ignora consultas, áreas privadas e fragmentos', () => {
  const origin = 'https://brechas-pt.vercel.app'
  const window = {} as {
    webAnalyticsBeforeSend: (e: { type: string; url: string }) => { url: string } | null
  }
  runInNewContext(readFileSync(new URL('../public/metricas.js', import.meta.url), 'utf8'), {
    window,
    URL,
    location: { origin },
  })
  const enviar = (path: string, type = 'pageview') =>
    window.webAnalyticsBeforeSend({ type, url: origin + path })
  assert.equal(enviar('/estatisticas#historico')?.url, origin + '/estatisticas')
  assert.equal(enviar('/', 'event'), null)
  for (const path of [
    '/admin',
    '/admin/entrar',
    '/verificar',
    '/avisar',
    '/minhas-empresas',
    '/?q=exemplo',
    '/brechas?q=exemplo',
  ])
    assert.equal(enviar(path), null)
})
