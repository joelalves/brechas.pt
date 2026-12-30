import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { fontesAtivas, observar, urlIndice, type Leitura } from '../src/server/observacao.ts'
import { pistaPublica, semEvidencia } from '../src/server/provas.ts'
import { arquivoRSS, artigoRSS } from '../src/server/rss-editorial.ts'
import { abrir } from '../src/server/db.ts'
import { integrar, relatorios } from '../src/server/recolha.ts'
import { arquivarPista, filaPistas, guardarPistas } from '../src/server/pistas.ts'

const agora = Date.parse('2026-12-30T23:15:00Z')
const dia = '2026-12-19'
const cncs = fontesAtivas().find((f) => f.id === 'F66')!
const f09 = fontesAtivas().find((f) => f.id === 'F09')!
const url = 'https://dyn.cncs.gov.pt/pt/detalhe/art/1234/nota-de-seguranca'
const sinal = pistaPublica(url, dia, 'Título privado da pista')
const rss = (itens: string) =>
  '<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>' + itens + '</channel></rss>'
const item = (link: string, texto: string, tag = 'description') =>
  '<item><title>Comunicado de incidente de segurança</title><link>' +
  link +
  '</link><pubDate>' +
  dia +
  '</pubDate><' +
  tag +
  '><![CDATA[' +
  texto +
  ']]></' +
  tag +
  '></item>'
const texto =
  '&lt;p&gt;Na an&amp;aacute;lise do incidente de seguran&amp;ccedil;a, a institui&amp;ccedil;&amp;atilde;o n&amp;atilde;o identificou evid&amp;ecirc;ncias de acesso indevido a dados pessoais.&lt;/p&gt;'
const guardar = (leituras: Leitura[]) => new Map(leituras.map((l) => [l.chave, l]))

function simular(t: TestContext, respostas: Map<string, string | number>) {
  const pedidos: string[] = []
  const mensagens: string[] = []
  t.mock.method(globalThis, 'fetch', async (u: string, o: RequestInit) => {
    if (u === 'https://ai-gateway.vercel.sh/v1/chat/completions') {
      mensagens.push(JSON.parse(String(o.body)).messages[1].content)
      return Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ a0: 'review' }) } }],
      })
    }
    pedidos.push(u)
    const v = respostas.get(u)
    return typeof v === 'string' ? new Response(v) : new Response(null, { status: v ?? 403 })
  })
  return { pedidos, mensagens }
}

test('retoma a pista do CNCS pelo RSS, distingue a decisão em cache e volta a analisar se o texto mudar', async (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  integrar(db, [], 'manual')
  guardarPistas(db, [
    { id: cncs.id, nome: cncs.nome, lidas: 1, falhou: false, selecionadas: [], pistas: [sinal] },
  ])
  const indice = urlIndice(cncs)
  const respostas = new Map([[indice, rss(item(url, texto))]])
  const { pedidos, mensagens } = simular(t, respostas)
  let cache = new Map<string, Leitura>()
  async function correr(id: string) {
    const ronda = await observar([], cache, agora, [cncs], {
      manual: true,
      pistas: filaPistas(db, agora),
      ia: { token: 'simulado' },
    })
    cache = guardar(ronda.leituras)
    assert(ronda.triagem?.emLeitura.has(sinal.id))
    return integrar(db, ronda.resultados, 'manual', false, {
      ...ronda,
      id,
      inicio: new Date(agora).toISOString(),
    })
  }
  const primeira = await correr('primeira')
  assert.equal(primeira.triagemPistas?.analisadas, 1)
  assert.equal(primeira.triagemPistas?.semEvidencia, 1)
  assert.equal(primeira.triagemPistas?.arquivadas, 1)
  assert.equal(primeira.triagemPistas?.pendentes, 0)
  assert.equal(filaPistas(db, agora).pendentes.length, 0)
  assert.equal(filaPistas(db, agora).acompanhadas[0].id, sinal.id)
  assert.equal(filaPistas(db, agora + 31 * 86400000).acompanhadas.length, 0)
  assert.equal(primeira.publicadas, 0)
  assert.match(mensagens[0], /não identificou evidências de acesso indevido/)
  assert.doesNotMatch(mensagens[0], /privado|&amp;|&lt;|<p>/)
  const segunda = await correr('segunda')
  assert.equal(mensagens.length, 1)
  assert.equal(segunda.triagemPistas?.analisadas, 0)
  assert.equal(segunda.triagemPistas?.arquivadas, 0)
  assert.equal(segunda.triagemPistas?.pendentes, 0)
  respostas.set(
    indice,
    rss(item(url, texto + ' Contudo, um novo relatório indica que foram expostos dados pessoais.')),
  )
  const terceira = await correr('terceira')
  assert.equal(terceira.triagemPistas?.analisadas, 1)
  assert.equal(terceira.triagemPistas?.reabertas, 1)
  assert.equal(terceira.triagemPistas?.motivos?.revisao_editorial, 1)
  assert.equal(filaPistas(db, agora).pendentes[0].id, sinal.id)
  assert.equal(filaPistas(db, agora).acompanhadas.length, 0)
  assert.equal(terceira.publicadas, 0)
  assert.equal(mensagens.length, 2)
  assert.deepEqual(pedidos, [indice, indice, indice])
  assert.doesNotMatch(JSON.stringify(relatorios(db)), /privado|nota-de-seguranca|não identificou/)
})

test('uma decisão antiga é revista uma vez, uma falha da IA não arquiva e o arquivo manual prevalece', async (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  integrar(db, [], 'manual')
  guardarPistas(db, [
    { id: cncs.id, nome: cncs.nome, lidas: 1, falhou: false, selecionadas: [], pistas: [sinal] },
  ])
  const indice = urlIndice(cncs)
  const respostas = new Map([[indice, rss(item(url, texto))]])
  const { mensagens } = simular(t, respostas)
  const ler = (cache: Map<string, Leitura>, token?: string) =>
    observar([], cache, agora, [cncs], { pistas: filaPistas(db, agora), ia: { token } })
  const falha = await ler(new Map())
  assert.equal(falha.ia?.estado, 'sem_acesso')
  assert.equal(falha.triagem?.semEvidencia?.size, 0)
  const antiga = await ler(new Map(), 'simulado')
  const linha = antiga.leituras.find((l) => l.decisaoPista === 'semEvidencia')!
  linha.decisaoPista = 'rever'
  delete linha.verificouNegativa
  const nova = await ler(guardar(antiga.leituras), 'simulado')
  assert.equal(mensagens.length, 2)
  assert.ok(nova.triagem?.semEvidencia?.has(sinal.id))
  assert.ok(arquivarPista(db, sinal.id))
  integrar(db, nova.resultados, 'manual', false, {
    ...nova,
    id: 'manual',
    inicio: new Date(agora).toISOString(),
  })
  assert.equal(filaPistas(db, agora).acompanhadas.length, 0)
  respostas.set(
    indice,
    rss(item(url, 'Foi confirmado um incidente de segurança com fuga de dados pessoais em Portugal.')),
  )
  await ler(new Map(), 'simulado')
  assert.equal(mensagens.length, 2)
  assert.equal(filaPistas(db, agora).pendentes.length, 0)
})

test('o silêncio, um desmentido parcial ou uma correção não bastam para arquivar', () => {
  const artigo = {
    canal: cncs.id,
    nome: cncs.nome,
    tipo: 'Oficial',
    url,
    titulo: 'Comunicado de segurança',
    data: dia,
    corpo: 'Não há indícios de fuga de dados pessoais.',
  }
  assert.ok(semEvidencia(artigo, []))
  assert.equal(semEvidencia({ ...artigo, ficha: 'caso-anterior' }, []), false)
  assert.equal(semEvidencia({ ...artigo, tipo: 'Pista' }, []), false)
  for (const corpo of [
    'A equipa corrigiu o incidente sem divulgar pormenores.',
    'Não há indícios de acesso indevido a palavras-passe.',
    artigo.corpo + ' Foram expostos endereços de email.',
    artigo.corpo + ' Há uma alegação de roubo de contactos.',
    artigo.corpo + ' A investigação em curso vai apurar a extensão do ataque.',
  ])
    assert.equal(semEvidencia({ ...artigo, corpo }, []), false, corpo)
})

test('índice indisponível ou sem o comunicado nunca autoriza visitar a referência da fila', async (t) => {
  const indice = urlIndice(cncs)
  const respostas = new Map<string, string | number>([[indice, 403]])
  const { pedidos, mensagens } = simular(t, respostas)
  const opcoes = {
    pistas: { pendentes: [{ ...sinal, canal: cncs.id }], arquivadas: new Set<string>() },
    ia: { token: 'simulado' },
  }
  const falha = await observar([], new Map(), agora, [{ ...cncs, videos: undefined }], opcoes)
  assert.equal(falha.triagem?.motivos?.get(sinal.id), 'fonte_indisponivel')
  respostas.set(indice, rss(item('https://outra.pt/pt/detalhe/art/1234/nota-de-seguranca', texto)))
  const falta = await observar([], new Map(), agora, [cncs], opcoes)
  assert.equal(falta.triagem?.motivos?.get(sinal.id), 'revisao_editorial')
  assert.equal(falta.triagem?.analisadas.size, 0)
  assert.deepEqual(pedidos, [indice, indice])
  assert.equal(mensagens.length, 0)
})

test('Cibersegurança.pt usa o artigo distribuído no RSS e exige uma única correspondência exata no arquivo', async (t) => {
  const link = 'https://www.ciberseguranca.pt/um-incidente-a-verificar/'
  const antiga =
    'https://www.ciberseguranca.pt/tem-passe-da-metro-mondego-os-seus-dados-podem-estar-nas-maos-erradas/'
  const sintra =
    'https://www.ciberseguranca.pt/preencheu-um-formulario-nos-smas-de-sintra-o-seu-iban-pode-ter-sido-copiado/'
  const indice = urlIndice(f09)
  assert.equal(arquivoRSS('F09', indice, antiga), indice + '?s=metro+mondego')
  assert.equal(arquivoRSS('F09', indice, sintra), indice + '?s=smas+sintra')
  assert.equal(arquivoRSS('F09', indice, link), undefined)
  assert.equal(arquivoRSS('F09', 'https://outra.pt/feed/', antiga), undefined)
  const artigo = (u: string) =>
    item(
      u,
      '<p>Notícia de incidente de segurança em Portugal sem confirmação do âmbito.</p>',
      'content:encoded',
    )
  assert.throws(() => artigoRSS(rss(artigo(link)), antiga, agora))
  assert.throws(() => artigoRSS(rss(artigo(antiga).repeat(2)), antiga, agora))
  assert.throws(() => artigoRSS(rss(item(antiga, texto)), antiga, agora))
  assert.equal(artigoRSS(rss(artigo(link) + artigo(antiga)), antiga, agora).data, dia)
  const { pedidos, mensagens } = simular(t, new Map([[indice, rss(artigo(link))]]))
  const resultado = await observar([], new Map(), agora, [f09], { ia: { token: 'simulado' } })
  assert.deepEqual(pedidos, [indice])
  assert.equal(resultado.resultados[0].incompletas, undefined)
  assert.equal(mensagens.length, 1)
})

test('uma pausa 429 identifica o momento de retoma sem fingir uma falha de artigo', async (t) => {
  const canal = fontesAtivas().find((f) => f.id === 'F57')!
  const indice = urlIndice(canal)
  const { pedidos } = simular(t, new Map([[indice, 429]]))
  const primeira = await observar([], new Map(), agora, [canal])
  const cache = guardar(primeira.leituras)
  const retomar = agora + 6 * 3_600_000
  assert.equal(primeira.resultados[0].retomarEm, retomar)
  const durante = await observar([], cache, retomar - 1, [canal], { manual: true })
  const fonte = durante.resultados[0]
  assert.equal(fonte.falha, 'pausa_429')
  assert.equal(fonte.retomarEm, retomar)
  assert.equal(fonte.incompletas, undefined)
  assert.deepEqual(pedidos, [indice])
  const db = abrir(':memory:')
  t.after(() => db.close())
  const publico = integrar(db, durante.resultados, 'manual', true)
  assert.equal(publico.acessos, undefined)
  assert.equal(relatorios(db)[0].acessos?.F57.retomarApos, new Date(retomar).toISOString())
  await observar([], cache, retomar, [canal])
  assert.deepEqual(pedidos, [indice, indice])
})
