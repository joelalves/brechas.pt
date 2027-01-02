import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { LogPedido } from '../src/server/logs.ts'
import { abrir } from '../src/server/db.ts'
import { filaPistas, guardarPistas, arquivarPista } from '../src/server/pistas.ts'
import { pesquisaGrok, lerRevisoesGrok } from '../src/server/revisao-grok.ts'
import { validarGrok } from '../src/server/grok-pistas.ts'
import { fontesAtivas, urlIndice } from '../src/server/observacao.ts'
import { preparar, reverGrok } from '../src/server/ronda.ts'
import { integrar } from '../src/server/recolha.ts'
import { painel, publicadas } from '../src/server/editorial.ts'

const dia = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' })
const cnpd = 'https://www.cnpd.pt/comunicacao-publica/noticias/nota-triagem/'
const eco = 'https://eco.sapo.pt/noticias/incidente-local/'
const x = 'https://x.com/CanalExemplo/status/1900000000000000123'
const titulo = 'Sinal privado da Exemplo sobre possível fuga de dados em Portugal'
const artigo = 'Exemplo confirma fuga de dados pessoais'
const texto =
  'A empresa portuguesa Exemplo confirmou uma fuga de dados pessoais em Portugal. Os dados expostos incluem email e telefone.'
const html = (conteudo = texto, nome = artigo) =>
  '<article><h1>' + nome + '</h1><time datetime="' + dia + '"></time><p>' + conteudo + '</p></article>'
const canal = (id: string) => fontesAtivas().find((f) => f.id === id)!
const indice = urlIndice(canal('F23'))
const link = '<a href="' + cnpd + '">' + artigo + '</a>'

function prepararCaso(t: TestContext, urls: string[], nome = titulo) {
  const db = abrir(':memory:')
  const antigo = { ...process.env }
  Object.assign(process.env, { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'dev' })
  t.after(() => {
    db.close()
    process.env = antigo
  })
  const { pistas } = validarGrok({
    source: 'grok',
    status: 'success',
    total_leads: urls.length,
    dry_run: false,
    leads: urls.map((url) => ({
      title: nome,
      country: 'PT',
      publication_date: dia,
      sources: [{ url }],
      requires_editorial_validation: true,
    })),
  })
  if (pistas.length)
    guardarPistas(
      db,
      [{ id: 'grok', nome: 'Grok', lidas: pistas.length, selecionadas: [], falhou: false, pistas }],
      undefined,
      undefined,
      'apenas-inserir',
    )
  const pedidos: string[] = []
  const respostas = new Map<string, string | number>([
    [indice, '<a href="/">Início</a>'],
    [cnpd, html()],
    [eco, html()],
  ])
  t.mock.method(globalThis, 'fetch', async (u: string, op: RequestInit) => {
    pedidos.push(u)
    if (op.redirect !== 'manual' || op.body || new Headers(op.headers).has('authorization'))
      pedidos.push('erro')
    const v = respostas.get(u) ?? '<rss><channel></channel></rss>'
    return typeof v === 'number' ? new Response(null, { status: v }) : new Response(v)
  })
  return { db, pistas, pedidos, respostas }
}

test('O agente consulta a referência da pista antes de coincidências de palavras do mesmo domínio', async (t) => {
  const { db, pedidos, respostas } = prepararCaso(t, [cnpd])
  const alternativas = Array.from({ length: 12 }, (_, i) => cnpd.replace('nota-triagem', 'outro-aviso-' + i))
  respostas.set(indice, alternativas.map((u) => '<a href="' + u + '">' + artigo + '</a>').join(' '))
  await reverGrok(db)
  const lidas = pedidos.filter((u) => alternativas.includes(u) || u === cnpd)
  assert.ok(lidas.length > 1)
  assert.equal(lidas[0], cnpd)
  assert.equal(lidas.filter((u) => u === cnpd).length, 1)
  assert.equal(publicadas(db).length, 0)
})

test('A verificação de DEV relê a publicação oficial sem usar o título privado ou publicar', async (t) => {
  const { db, pistas, pedidos } = prepararCaso(t, [cnpd, eco])
  const resultado = await reverGrok(db)
  assert.equal(resultado.length, 2)
  assert.equal(pedidos.filter((u) => u === cnpd).length, 1)
  assert.equal(pedidos.filter((u) => u === eco).length, 1)
  const mapa = lerRevisoesGrok(
    db,
    pistas.map((p) => p.id),
  )
  assert.equal(mapa.get(pistas[0].id)?.estado, 'oficial')
  assert.ok(mapa.get(pistas[0].id)?.fontes.includes(cnpd))
  assert.equal(filaPistas(db).pendentes.length, 2)
  assert.equal(publicadas(db).length, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM fichas').get()?.n, 0)
  assert.ok(!JSON.stringify(resultado).includes(titulo))
  assert.ok(!pedidos.some((u) => u.includes('grok') || u.includes('ai-gateway') || u === 'erro'))
})
test('O agente verifica o ID pelo oEmbed e só aceita provas dos canais editoriais', async (t) => {
  const { db, pistas, pedidos, respostas } = prepararCaso(t, [x])
  respostas.set(indice, link)
  const revisoes = await reverGrok(db)
  assert.equal(revisoes[0].estado, 'oficial')
  assert.deepEqual(revisoes[0].fontes, [cnpd])
  const consultas = pedidos.filter((u) => u.includes('x.com/'))
  assert.equal(consultas.length, 1)
  assert.equal(new URL(consultas[0]).searchParams.get('url'), 'https://x.com/i/status/1900000000000000123')
  assert.equal(
    pedidos.some(
      (u) =>
        (u.includes('x.com/') && !u.startsWith('https://publish.x.com/oembed?')) ||
        u.includes('CanalExemplo') ||
        u.includes('grok') ||
        u === 'erro',
    ),
    false,
  )
  assert.equal(publicadas(db).length, 0)
  respostas.set(indice, '<a href="/">Início</a>')
  assert.equal((await reverGrok(db))[0].estado, 'pendente')
  assert.equal(lerRevisoesGrok(db, [pistas[0].id]).get(pistas[0].id)?.estado, 'pendente')
  assert.equal(filaPistas(db).pendentes.length, 1)
})
test('A ronda normal considera o Grok e retém as provas do caso fora da publicação automática', async (t) => {
  const { db, pistas, respostas } = prepararCaso(t, [x, cnpd])
  integrar(db, [], 'manual')
  const antes = publicadas(db).length
  respostas.set(indice, link)
  const ronda = await preparar(db, 'verificar-grok')
  assert.equal(ronda.verificacoesGrok?.length, 2)
  assert.ok(ronda.verificacoesGrok?.every((r) => r.estado === 'oficial'))
  assert.ok(!ronda.resultados.some((r) => r.selecionadas.some((f) => f.fontes.includes(cnpd))))
  const r = integrar(db, ronda.resultados, 'manual', false, ronda)
  assert.equal(r.publicadas, 0)
  assert.equal(publicadas(db).length, antes)
  assert.equal(
    lerRevisoesGrok(
      db,
      pistas.map((p) => p.id),
    ).size,
    2,
  )
  assert.equal(filaPistas(db).pendentes.length, 2)
  const privados = painel(db).filter((f) => f.estado === 'Rascunho' && f.trabalho.fontes.includes(cnpd))
  assert.equal(privados.length, 1)
  assert.equal(privados[0].publicada, null)
  assert.equal(privados[0].trabalho.emInvestigacao, 'sim')
  assert.equal(JSON.stringify(privados).includes('Sinal privado'), false)
  assert.equal(r.investigacao?.rascunhos, 1)
  assert.ok(!JSON.stringify(r).includes('Sinal privado'))
})
test('Indisponibilidade, negação explícita e uma só notícia de imprensa não são confirmações', async (t) => {
  const { db, respostas } = prepararCaso(t, [cnpd, eco], 'Exemplo em Portugal')
  respostas.set(cnpd, 503)
  respostas.set(eco, 503)
  assert.equal((await reverGrok(db)).find((v) => v.estado === 'indisponivel')?.estado, 'indisponivel')
  respostas.set(
    cnpd,
    html(
      'A Exemplo informou que não encontrou indícios de exposição de dados pessoais.',
      'Comunicado da Exemplo',
    ),
  )
  assert.ok((await reverGrok(db)).some((r) => r.estado === 'negativa'))
  respostas.set(eco, html())
  const rs = await reverGrok(db)
  assert.ok(rs.some((r) => r.estado === 'conflito'))
  respostas.set(cnpd, 503)
  assert.ok((await reverGrok(db)).some((r) => r.estado === 'parcial'))
  assert.equal(filaPistas(db).pendentes.length, 2)
  assert.equal(publicadas(db).length, 0)
})
test('Sem fila elegível o agente não consulta sequer os índices nem o serviço de teste', async (t) => {
  const { db, pedidos, pistas } = prepararCaso(t, [x])
  const fila = filaPistas(db)
  assert.equal(
    pesquisaGrok([{ ...fila.pendentes[0], fonte: 'https://fora.invalid/artigo-local' }], Date.now()),
    undefined,
  )
  assert.equal(pesquisaGrok([{ ...fila.pendentes[0], canal: 'teste' }], Date.now()), undefined)
  assert.ok(arquivarPista(db, pistas[0].id))
  assert.deepEqual(await reverGrok(db), [])
  process.env.VERCEL_ENV = 'production'
  await assert.rejects(reverGrok(db))
  assert.equal(pedidos.length, 0)
})

test('Um comunicado oficial sem palavras de incidente no índice permite verificar uma pista do X', async (t) => {
  const { db, respostas, pedidos } = prepararCaso(t, [x])
  respostas.set(indice, '<a href="' + cnpd + '">Comunicado da Exemplo</a>')
  respostas.set(
    cnpd,
    html(
      'A Exemplo informou que não encontrou indícios de exposição de dados pessoais.',
      'Comunicado da Exemplo',
    ),
  )
  const [v] = await reverGrok(db)
  assert.equal(v.estado, 'negativa')
  assert.deepEqual(v.fontes, [cnpd])
  assert.equal(pedidos.filter((u) => u === cnpd).length, 1)
  assert.equal(publicadas(db).length, 0)
})
test('Notícias com uma única origem ou conteúdo repetido não dão confirmação independente', async (t) => {
  const { db } = prepararCaso(t, [x])
  const pesquisa = pesquisaGrok(filaPistas(db).pendentes, Date.now())!
  const prova = {
    canal: 'F03',
    url: eco,
    origem: 'lusa',
    data: dia,
    assinatura: 'a',
    oficial: false,
    entidade: 'Exemplo',
    setor: 'Outros',
    dados: ['Email'],
    medidas: [],
    exposicao: true,
  }
  const outra = {
    ...prova,
    canal: 'F11',
    url: 'https://tugatech.com.pt/noticias/incidente-local/',
    assinatura: 'b',
  }
  const estado = (p: typeof prova) => pesquisa.concluir([prova, p], new Map(), false)[0].estado
  assert.equal(estado(outra), 'parcial')
  assert.equal(estado({ ...outra, origem: 'propria', assinatura: 'a' }), 'parcial')
  assert.equal(estado({ ...outra, origem: 'propria' }), 'cruzada')
  assert.equal(estado({ ...outra, origem: 'propria', entidade: 'Outra organização' }), 'parcial')
  assert.equal(estado({ ...outra, origem: 'propria', data: '2020-04-04' }), 'parcial')
})

test('Grok usa a forma canónica do ECO e consulta o artigo se falhar o índice do Público', async (t) => {
  const segmento = dia.replaceAll('-', '/')
  const noticia = 'https://eco.sapo.pt/' + segmento + '/exemplo-comunicado'
  const publico = 'https://www.publico.pt/' + segmento + '/economia/noticia/nota-exemplo-1234567'
  const { db, respostas, pedidos } = prepararCaso(t, [noticia, publico])
  respostas.set(noticia + '/', html())
  respostas.set(urlIndice(canal('F45')), 503)
  respostas.set(publico, html())
  const log = new LogPedido('/admin/pistas', 'POST')
  const resultados = await reverGrok(db, log)
  assert.equal(resultados.length, 2)
  assert.ok(pedidos.includes(noticia + '/'))
  assert.ok(!pedidos.includes(noticia))
  assert.ok(pedidos.includes(publico))
  assert.ok(resultados.every((r) => r.fontes.length && r.estado !== 'indisponivel'))
  const medidas = JSON.stringify(log['consultaGrok'])
  assert.match(medidas, /www.publico.pt/)
  assert.match(medidas, /eco.sapo.pt/)
  assert.ok(!medidas.includes('exemplo') && !medidas.includes('1234567'))
  assert.equal(publicadas(db).length, 0)
})

test('Um bloqueio ou limite de acesso ao índice impede a tentativa direta do Grok', async (t) => {
  const { db, respostas, pedidos } = prepararCaso(t, [cnpd])
  for (const status of [403, 429]) {
    respostas.set(indice, status)
    await reverGrok(db)
    assert.ok(!pedidos.includes(cnpd))
  }
})
