import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { arquivo } from '../src/server/arquivo.ts'
import { abrir } from '../src/server/db.ts'
import { alterar, criar, obter, publicarAutomaticamente } from '../src/server/editorial.ts'
import { integrar } from '../src/server/recolha.ts'

function preparar(t: TestContext) {
  const db = abrir(':memory:')
  t.after(() => db.close())
  integrar(db, [], 'manual')
  // O trigger conta também as tentativas descartadas por INSERT OR IGNORE.
  db.exec(`CREATE TEMP TABLE tentativas (chave TEXT);
    CREATE TEMP TRIGGER contar BEFORE INSERT ON origens
    BEGIN INSERT INTO tentativas VALUES (new.chave); END`)
  const tentativas = () =>
    db
      .prepare('SELECT chave FROM tentativas ORDER BY chave')
      .all()
      .map((r) => r.chave)
  const dona = (chave: string) => db.prepare('SELECT ficha FROM origens WHERE chave=?').get(chave)?.ficha
  return { db, tentativas, dona }
}

test('uma recolha só insere origens novas, mesmo com canais repetidos e nova migração', (t) => {
  const { db, tentativas } = preparar(t)
  const canal = { nome: 'Teste', lidas: arquivo.length, selecionadas: arquivo, falhou: false }
  db.exec('DELETE FROM edicoes')
  const r = integrar(db, [canal, canal], 'horária')
  assert.equal(r.publicadas, 0)
  assert.equal(r.repetidas, 2 * arquivo.length)
  assert.deepEqual(tentativas(), [])
  const ficha = {
    ...arquivo[0],
    entidade: 'Exemplo',
    fontes: [
      'https://www.rtp.pt/noticias/primeira_n12345',
      'https://www.rtp.pt/noticias/revista_n12345?ref=2',
      'https://www.example.org/item/?p=2&id=3&ref=5',
      'https://example.org/item?id=3&p=2',
      'https://news.ycombinator.com/item?id=456',
      'https://ransomfeed.it/index.php?page=post_details&id_post=789',
    ],
  }
  const resultado = { ...canal, lidas: 1, selecionadas: [ficha] }
  assert.equal(integrar(db, [resultado], 'manual').publicadas, 1)
  assert.equal(integrar(db, [resultado], 'manual').repetidas, 1)
  assert.deepEqual(tentativas(), ['example.org/item?id=3&p=2', 'hn-456', 'rf-789', 'rtp.pt/n12345'])
})

test('a primeira associação sobrevive a uma correção, retirada e tentativa de reutilização', (t) => {
  const { db, tentativas, dona } = preparar(t)
  const ficha = { ...arquivo[0], entidade: 'Exemplo', fontes: ['https://example.org/antes'] }
  const id = publicarAutomaticamente(db, ficha)!
  integrar(db, [], 'manual')
  alterar(db, id, 1, 'editor', {
    acao: 'corrigir',
    conferido: true,
    ficha: { ...ficha, fontes: ['https://example.org/depois'] },
  })
  alterar(db, id, 2, 'editor', { acao: 'retirar', motivo: 'Rever publicação' })
  criar(db, { ...ficha, entidade: 'Outra entidade' }, 'editor')
  integrar(db, [], 'horária', true)
  assert.equal(dona('example.org/depois'), undefined)
  integrar(db, [], 'horária')
  assert.equal(dona('example.org/antes'), id)
  assert.equal(dona('example.org/depois'), id)
  assert.equal(obter(db, id)?.estado, 'Retirada')
  assert.deepEqual(tentativas(), ['example.org/antes', 'example.org/depois'])
})

test('as revisões na mesma ronda detetam conflitos e uma transação anulada não retém origens', (t) => {
  const { db, dona } = preparar(t)
  const revisoes = ['Primeira', 'Segunda'].map((entidade) => {
    const f = { ...arquivo[0], entidade, fontes: ['https://example.org/' + entidade] }
    const id = publicarAutomaticamente(db, f)!
    const dados = ['Email']
    return {
      id,
      versao: 1,
      dados,
      medidas: [],
      confirmar: false,
      provas: [
        {
          id,
          versao: 1,
          entidade,
          setor: f.setor,
          dados,
          medidas: [],
          exposicao: true,
          url: 'https://example.org/comunicado',
          origem: 'example.org',
          data: f.data,
          canal: 'F23',
          assinatura: 'teste',
          oficial: true,
        },
      ],
    }
  })
  const ronda = { id: 'teste', inicio: new Date().toISOString(), leituras: [], resultados: [], revisoes }
  const gravar = () => integrar(db, [], 'horária', false, ronda)
  db.exec("CREATE TRIGGER travar BEFORE INSERT ON recolhas BEGIN SELECT RAISE(ABORT,'falha final'); END")
  assert.throws(gravar, /falha final/)
  assert.equal(dona('example.org/comunicado'), undefined)
  db.exec('DROP TRIGGER travar')
  const r = gravar()
  assert.equal(r.atualizadas, 1)
  assert.equal(r.pendentes, 1)
  assert.equal(dona('example.org/comunicado'), revisoes[0].id)
  assert.equal(obter(db, revisoes[1].id)?.versao, 1)
})
