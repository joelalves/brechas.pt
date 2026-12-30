import { test } from 'node:test'
import assert from 'node:assert/strict'
import { amostra } from '../scripts/amostra.ts'
import { abrir } from '../src/server/db.ts'
import { comDecisao } from '../src/server/decisoes.ts'
import { fichaComProcesso, obter, publicarAutomaticamente } from '../src/server/editorial.ts'
import { avaliar, consumoSeguro } from '../src/server/inteligencia.ts'
import { integrar, relatorios, resumoIA } from '../src/server/recolha.ts'
import { paraAcompanhamento } from '../src/server/ronda.ts'

test('o seguimento só recebe versões públicas idênticas, mesmo com chaves reordenadas', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const f = amostra[0]
  const inserir = db.prepare(`INSERT INTO fichas(id,versao,estado,trabalho,visivel,atualizada,publicada)
    VALUES(?,1,?,?,?,'2026-03-01','2026-02-01')`)
  const texto = JSON.stringify(f)
  const privado = JSON.stringify({
    ...f,
    titulo: 'Edição privada',
    fontes: ['https://example.org/reservado'],
  })
  inserir.run('automatica', 'Por validar', texto, JSON.stringify({ ...f, automatica: true }))
  inserir.run('reserva', 'Publicada', privado, texto)
  inserir.run('sem-publicacao', 'Publicada', privado, null)
  inserir.run('rascunho', 'Rascunho', privado, privado)
  inserir.run('retirada', 'Retirada', texto, texto)
  inserir.run('validada', 'Publicada', texto, texto)
  inserir.run('antiga', 'Publicada', texto, JSON.stringify(Object.fromEntries(Object.entries(f).reverse())))
  const registos = paraAcompanhamento(db)
  assert.deepEqual(
    registos.map((r) => r.id),
    ['antiga', 'validada', 'automatica'],
  )
  assert.deepEqual(
    registos.map((r) => r.trabalho),
    [f, f, f],
  )
  assert.doesNotMatch(JSON.stringify(registos), /privada|reservado|visivel|comparar/)
})

test('a procura de processos respeita as decisões antigas, remoções explícitas e edições privadas', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const id = 'municipio-de-lisboa-2021-07-01'
  const f = amostra[0]
  const sancao = comDecisao(id, f).sancao!
  const consultar = (origem: 'visivel' | 'trabalho') => fichaComProcesso(db, 'outro', sancao, origem)
  const base = JSON.stringify(f)
  db.prepare(
    `INSERT INTO fichas(id,versao,estado,trabalho,visivel,atualizada,publicada)
    VALUES(?,1,'Publicada',?,?,'2026-03-01','2026-02-01')`,
  ).run(id, base, base)
  assert.equal(consultar('trabalho')?.entidade, f.entidade)
  assert.equal(fichaComProcesso(db, id, sancao, 'visivel'), undefined)
  db.prepare("UPDATE fichas SET trabalho=?,estado='Rascunho'").run(JSON.stringify({ ...f, sancao: null }))
  assert.equal(consultar('trabalho'), undefined)
  assert.equal(consultar('visivel')?.entidade, f.entidade)
  db.exec('UPDATE fichas SET visivel=trabalho')
  assert.equal(consultar('visivel'), undefined)
  const outro = {
    ...f,
    entidade: 'Outra',
    sancao: { ...sancao, processo: sancao.processo.toLowerCase().replaceAll(' ', '') },
  }
  db.prepare('UPDATE fichas SET trabalho=?').run(JSON.stringify(outro))
  assert.equal(consultar('trabalho')?.entidade, 'Outra')
  assert.equal(consultar('visivel'), undefined)
})

test('o índice por entidade conserva o desempate e o limite de trinta dias', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  integrar(db, [], 'manual')
  const caso = (data: string) => ({
    ...amostra[0],
    entidade: 'Exemplo Portugal',
    data,
    fontes: ['https://example.org/porta/' + data],
  })
  publicarAutomaticamente(db, caso('2025-01-01'))
  const ultimo = publicarAutomaticamente(db, caso('2025-01-02'))!
  const canal = {
    nome: 'Teste',
    lidas: 3,
    falhou: false,
    selecionadas: ['2025-01-15', '2025-02-01', '2025-02-02'].map((data) => ({
      ...caso(data),
      entidade: 'Exemplo',
    })),
  }
  const r = integrar(db, [canal], 'manual')
  assert.deepEqual([r.publicadas, r.repetidas], [1, 2])
  const consultar = db.prepare('SELECT ficha FROM origens WHERE chave=?')
  assert.equal(consultar.get('example.org/porta/2025-01-15')?.ficha, ultimo)
  assert.equal(consultar.get('example.org/porta/2025-02-01')?.ficha, ultimo)
  assert.notEqual(consultar.get('example.org/porta/2025-02-02')?.ficha, ultimo)
  assert.equal(obter(db, ultimo)?.versao, 1)
})

test('a IA recebe apenas uma cópia das frases consecutivas e mantém ressalvas e decisões independentes', async (t) => {
  const titulo = 'Exemplo confirma uma fuga de dados em Portugal'
  const frase = 'A entidade alertou todos os clientes através dos canais oficiais.'
  const ressalva = 'A entidade não confirmou a exposição de dados bancários.'
  const corpo = [titulo + '.', frase, frase, ressalva, frase].join(' ')
  const artigos = ['a', 'b'].map((canal) => ({
    artigo: {
      canal,
      nome: canal,
      tipo: 'Imprensa',
      titulo,
      corpo,
      data: '2026-12-01',
      url: 'https://example.org/' + canal,
    },
  }))
  let enviados: { id: string; title: string; text: string }[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, op: RequestInit) => {
    enviados = JSON.parse(JSON.parse(String(op.body)).messages[1].content)
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: '{"a0":"review","a1":"irrelevant"}' } }],
      usage: {
        prompt_tokens: 120,
        completion_tokens: 25,
        prompt_tokens_details: { cached_tokens: 30 },
        id: 'reservado',
      },
    })
  })
  const { ia, resultados } = await avaliar(artigos, 'simulado')
  assert.deepEqual(
    enviados.map((a) => a.id),
    ['a0', 'a1'],
  )
  for (const a of enviados) {
    assert.equal(a.title, titulo)
    assert.equal(a.text, [frase, ressalva, frase].join(' '))
  }
  assert.equal(resultados.get(artigos[0])?.decision, 'review')
  assert.equal(resultados.get(artigos[1])?.decision, 'irrelevant')
  assert.deepEqual(consumoSeguro(ia), { tokensEntrada: 120, tokensSaida: 25, tokensCache: 30 })
  assert.deepEqual(consumoSeguro({ tokensEntrada: 12, tokensCache: 15, tokensSaida: -1 }), {
    tokensEntrada: 12,
  })
  assert.deepEqual(consumoSeguro({ tokensEntrada: NaN, tokensCache: 0, tokensSaida: 1.5 }), {})
  const db = abrir(':memory:')
  t.after(() => db.close())
  const ronda = {
    id: 'teste',
    inicio: new Date().toISOString(),
    ia,
    leituras: [],
    revisoes: [],
    resultados: [],
  }
  const r = integrar(db, [], 'manual', false, ronda)
  assert.deepEqual(relatorios(db)[0].ia, ia)
  assert.doesNotMatch(JSON.stringify(r.ia), /reservado|simulado|example.org/)
  assert.doesNotMatch(JSON.stringify(resumoIA(ia)), /tokens/)
})
