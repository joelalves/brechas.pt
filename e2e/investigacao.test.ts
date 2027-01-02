import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { abrir, transacao } from '../src/server/db.ts'
import { painel, publicadas } from '../src/server/editorial.ts'
import { observar, fontesAtivas, urlIndice } from '../src/server/observacao.ts'
import { filaPistas, guardarPistas, idPublica, arquivarPista, paginaPistas } from '../src/server/pistas.ts'
import { correspondencia, fichasDasPistas } from '../src/server/associacoes-pistas.ts'
import { pesquisaPistas, agrupar } from '../src/server/pesquisa-pistas.ts'
import {
  aplicarInvestigacao,
  pareceres,
  rascunhosInvestigacao,
  ultimaInvestigacao,
} from '../src/server/investigacao.ts'
import { investigarFila } from '../src/server/ronda.ts'
import { lerNotas } from '../src/server/notas-investigacao.ts'
import { hoje } from '../src/data/registro.ts'
import { pesquisaGrok } from '../src/server/revisao-grok.ts'
import { validarGrok } from '../src/server/grok-pistas.ts'

const dia = hoje()
const caso = 'https://threat.pt/pt/ciberataques/exemplo-portugal-2026-12'
const aviso = 'https://www.cnpd.pt/comunicacao-publica/noticias/exemplo-incidente/'
const noticia = 'https://www.ciberseguranca.pt/exemplo-incidente-seguranca/'
const item = (entidade = 'Exemplo Portugal', fonte = caso) => ({
  id: idPublica(fonte),
  canal: 'F67',
  titulo: 'THREAT.PT · ' + entidade + ' (confirmado)',
  data: dia,
  fonte,
})
const nota = [
  caso,
  aviso,
  'relato',
  'Existe uma notificação a confirmar pela redação.',
  'Apurar o impacto em Portugal.',
].join('|')
const indice = (id: string) => urlIndice(fontesAtivas().find((f) => f.id === id)!)
const xml =
  '<rss><channel><item><title>Exemplo Portugal (confirmado)</title><link>' +
  caso +
  '</link><pubDate>' +
  dia +
  '</pubDate></item></channel></rss>'
function preparar(t: TestContext, itens = [item()]) {
  const db = abrir(':memory:')
  t.after(() => db.close())
  guardarPistas(db, [
    { id: 'F67', nome: 'RSS', lidas: itens.length, selecionadas: [], falhou: false, pistas: itens },
  ])
  const respostas = new Map<string, string>([[indice('F67'), xml]])
  const pedidos: string[] = []
  t.mock.method(globalThis, 'fetch', async (u: string, op: RequestInit) => {
    pedidos.push(u)
    assert.equal(op.redirect, 'manual')
    return new Response(respostas.get(u) ?? '<rss><channel></channel></rss>')
  })
  return { db, respostas, pedidos }
}

test('Investigar a fila pesquisa o nome em índices oficiais e jornalísticos e não publica nem duplica', async (t) => {
  const { db, respostas, pedidos } = preparar(t)
  respostas.set(indice('F23'), '<a href="' + aviso + '">Comunicado Exemplo Portugal</a>')
  respostas.set(
    indice('F09'),
    '<rss><channel><item><title>Exemplo Portugal informa os clientes</title><link>' +
      noticia +
      '</link><pubDate>' +
      dia +
      '</pubDate></item></channel></rss>',
  )
  const html =
    '<article><h1>Exemplo confirma fuga de dados pessoais</h1><time datetime="' +
    dia +
    '"></time><p>A empresa portuguesa Exemplo confirmou uma fuga de dados pessoais em Portugal. Os dados expostos incluem email e telefone.</p></article>'
  respostas.set(aviso, html)
  respostas.set(noticia, html)
  const r = await investigarFila(db)
  assert.equal(pedidos.filter((u) => u === aviso).length, 1)
  assert.ok(pedidos.includes(noticia))
  assert.ok(!pedidos.includes(caso))
  assert.equal(r.criadas.length, 1)
  assert.equal(publicadas(db).length, 0)
  const f = painel(db)[0]
  assert.equal(f.estado, 'Rascunho')
  assert.equal(f.trabalho.emInvestigacao, 'sim')
  assert.ok(f.trabalho.fontes.includes(aviso))
  assert.equal(fichasDasPistas(db, [item().id]).get(item().id)?.id, f.id)
  assert.match(pareceres(db, [item().id]).get(item().id)!.motivo, /oficial/)
  assert.equal(ultimaInvestigacao(db, true)?.pistas, 1)
  const outra = await investigarFila(db)
  assert.equal(outra.criadas.length, 0)
  assert.equal(outra.ligadas, 1)
  assert.deepEqual(rascunhosInvestigacao(db), [{ id: f.id, entidade: f.trabalho.entidade }])
  assert.equal(paginaPistas(db, null).pagina.total, 1)
  assert.equal(paginaPistas(db, null, false, true).pagina.total, 0)
  assert.deepEqual(painel(db), [f])
  assert.equal(db.prepare('SELECT count(*) AS n FROM historico').get()?.n, 1)
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='recolhas'").get()?.n, 0)
})

test('a investigação da Pizza Hut Portugal já grava o logótipo no primeiro rascunho privado', async (t) => {
  const { db, respostas, pedidos } = preparar(t, [item('Pizza Hut Portugal')])
  respostas.set(indice('F67'), xml.replace('Exemplo Portugal', 'Pizza Hut Portugal'))
  const r = await investigarFila(db, nota)
  assert.equal(r.criadas.length, 1)
  const f = painel(db)[0]
  assert.equal(f.estado, 'Rascunho')
  assert.equal(f.trabalho.entidade, 'Pizza Hut Portugal')
  assert.equal(f.trabalho.logotipo, '/logos/pizza-hut.png')
  assert.equal(publicadas(db).length, 0)
  assert.equal(pedidos.some((url) => /wikidata|wikimedia|pizzahut/i.test(url)), false)
})

test('Um caso novo do RSS motiva pesquisa na mesma ronda, mesmo com título neutro no índice', async (t) => {
  const { respostas, pedidos } = preparar(t, [])
  respostas.set(indice('F23'), '<a href="' + aviso + '">Nota sobre a Exemplo</a>')
  respostas.set(
    aviso,
    '<article><h1>Exemplo</h1><time datetime="' +
      dia +
      '"></time><p>A Exemplo em Portugal vai publicar o seu relatório de atividade no final deste trimestre.</p></article>',
  )
  const r = await observar(
    [],
    new Map(),
    Date.now(),
    fontesAtivas().filter((f) => ['F23', 'F67'].includes(f.id)),
    { pistas: { pendentes: [], arquivadas: new Set() } },
  )
  assert.equal(r.investigacao?.length, 1)
  assert.ok(pedidos.includes(aviso))
  assert.equal(r.investigacao![0].relatos.length, 0)
  assert.equal(r.investigacao![0].provas.length, 0)
})

test('Notas privadas, fontes sem acesso e ressalvas nunca contam como confirmação automática', async (t) => {
  const { db, pedidos } = preparar(t)
  assert.equal((await investigarFila(db)).criadas.length, 0)
  assert.equal((await investigarFila(db, nota.replace('relato', 'ressalva'))).criadas.length, 0)
  assert.equal((await investigarFila(db)).criadas.length, 0)
  assert.equal((await investigarFila(db, nota)).criadas.length, 1)
  assert.ok(!pedidos.includes(aviso))
  assert.equal(publicadas(db).length, 0)
  assert.match(painel(db)[0].trabalho.factos, /notificação/)
  assert.throws(() => lerNotas(nota.replace(aviso, 'https://origem.invalid/documento-publico'), [item()]))
  assert.throws(() => lerNotas(nota.replace(aviso, 'https://www.cnpd.pt@origem.invalid/documento'), [item()]))
  assert.throws(() => lerNotas(nota, []))
})

test('Uma única investigação reúne três alertas. Nem o X nem o RSS confirmam o relato', async (t) => {
  const { db } = preparar(t)
  const { pistas } = validarGrok({
    source: 'grok',
    status: 'success',
    total_leads: 2,
    dry_run: false,
    leads: [1, 2].map((n) => ({
      title: 'Possível fuga de dados da Exemplo em Portugal',
      organisation: 'Exemplo',
      country: 'PT',
      publication_date: dia,
      sources: [{ url: 'https://x.com/CanalExemplo/status/190000000000000012' + n }],
      requires_editorial_validation: true,
    })),
  })
  guardarPistas(db, [{ id: 'grok', nome: 'Grok', lidas: 2, selecionadas: [], falhou: false, pistas }])
  const fila = filaPistas(db).pendentes
  const grupos = agrupar(fila, pesquisaGrok(fila, Date.now()))
  assert.equal(grupos.length, 1)
  assert.equal(grupos[0].pistas.length, 3)
  const r = await investigarFila(db, nota.replace(aviso, caso).replace('relato', 'alegacao'))
  assert.equal(r.pistas, 3)
  assert.equal(r.criadas.length, 1)
  assert.equal(
    fichasDasPistas(
      db,
      fila.map((p) => p.id),
    ).size,
    3,
  )
  assert.equal(painel(db)[0].trabalho.certeza, 'Exposição por confirmar')
  assert.equal(publicadas(db).length, 0)
  assert.ok(!JSON.stringify(painel(db)).includes('x.com'))
})

test('Data do ataque diferente da divulgação, ambiguidade, nomes parciais e arquivo durante a leitura', (t) => {
  const p = { ...item(), data: '2026-12-09' }
  const f = {
    id: 'a',
    entidade: 'Exemplo',
    titulo: 'Nota',
    fontes: [],
    data: '2026-12-21',
    incidente: p.data,
  }
  assert.equal(correspondencia([f])(p)?.ficha, 'a')
  assert.equal(correspondencia([f, { ...f, id: 'b' }])(p), undefined)
  assert.equal(correspondencia([f])({ ...p, incidente: '2026-11-15' }), undefined)
  assert.equal(correspondencia([f])({ ...p, titulo: 'THREAT.PT · Exemplo Dois (confirmado)' }), undefined)
  const { db } = preparar(t)
  const investigacao = agrupar([item()])
  arquivarPista(db, item().id)
  const r = transacao(db, () =>
    aplicarInvestigacao(db, { investigacao, resultados: [] }, lerNotas(nota, [item()])),
  )
  assert.equal(r.pistas, 0)
  assert.equal(painel(db).length, 0)
})

test('Só um intervalo curto e explícito de atividade identifica a data do ataque referida pelo RSS', () => {
  const p = { ...item(), data: '2026-12-09' }
  const f = {
    id: 'a',
    entidade: 'Exemplo',
    titulo: 'Nota',
    fontes: [],
    data: '2026-12-21',
    factos: 'A empresa identificou atividade maliciosa entre 9 e 10 de dezembro em servidores.',
  }
  assert.equal(correspondencia([f])(p)?.ficha, 'a')
  assert.equal(correspondencia([f])({ ...p, data: '2026-12-10' })?.ficha, 'a')
  assert.equal(correspondencia([f])({ ...p, data: '2026-12-11' }), undefined)
  assert.equal(correspondencia([f])({ ...p, incidente: '2026-11-12' }), undefined)
  assert.equal(correspondencia([{ ...f, incidente: '2026-12-01' }])(p), undefined)
  assert.equal(correspondencia([f, { ...f, id: 'b' }])(p), undefined)
  for (const factos of [
    'A empresa publicou um aviso entre 9 e 10 de dezembro.',
    'A empresa não identificou atividade maliciosa entre 9 e 10 de dezembro.',
    'O incidente ocorreu entre 9 e 10 de dezembro de 2025.',
    'O incidente ocorreu entre 9 e 10 de dezembro de 2027.',
    'O incidente ocorreu entre 9 e 18 de dezembro.',
    f.factos + ' O ataque ocorreu entre 15 e 16 de dezembro.',
  ])
    assert.equal(correspondencia([{ ...f, factos }])(p), undefined)
})

test('70 pistas reprocessadas e segundas leituras sem atribuir um incidente só pelo nome', (t) => {
  const itens = Array.from({ length: 70 }, (_, n) => item('Organização nº ' + n, caso + '-' + n))
  const { db } = preparar(t, itens)
  assert.equal(paginaPistas(db, '3', false, true).pistas.length, 20)
  const pesquisa = pesquisaPistas(filaPistas(db).pendentes)
  const investigacao = pesquisa.concluir([])
  const r = transacao(db, () =>
    aplicarInvestigacao(db, {
      investigacao,
      resultados: [
        { id: 'F09', falhou: true },
        { id: 'F67', falhou: false },
      ],
    }),
  )
  assert.deepEqual(ultimaInvestigacao(db)?.canaisComFalha, ['F09'])
  assert.equal(r.pistas, 70)
  assert.equal(r.grupos, 70)
  assert.equal(r.pendentes, 70)
  assert.equal(
    pareceres(
      db,
      itens.map((p) => p.id),
    ).size,
    70,
  )
  assert.equal(painel(db).length, 0)
})
