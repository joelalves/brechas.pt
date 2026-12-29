import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { abrir } from '../src/server/db.ts'
import { definirConta, entrar, sessao, Limite } from '../src/server/auth.ts'
import { criar, alterar, obter, historico, publicadas } from '../src/server/editorial.ts'
import { validar, lerFicha, filtrar, ErroEditorial, type Ficha } from '../src/data/registro.ts'
import { parecidos } from '../src/data/parecidos.ts'
import { amostra } from '../scripts/amostra.ts'

const exemplo: Ficha = {
  ...amostra[0],
  entidade: 'Associação de Évora',
  data: '2022-10-12',
  dados: ['Telefone', 'NIF', 'Email'],
}

test('os exemplos têm fontes, ações e medidas para ambos os públicos', () => {
  for (const ficha of amostra) validar(ficha)
})
test('o editor elimina duplicados e normaliza as quebras de linha', () => {
  const ficha = lerFicha(
    new URLSearchParams({
      dados: ' NIF, Email, NIF ',
      fontes: 'https://example.org/\r\nhttps://example.org/',
      titulo: ' Aviso ',
      entidade: 'Entidade',
    }),
  )
  assert.deepEqual(ficha.dados, ['NIF', 'Email'])
  assert.deepEqual(ficha.fontes, ['https://example.org/'])
  assert.equal(ficha.titulo, 'Aviso')
  validar(ficha, false)
  assert.throws(() => validar(ficha), ErroEditorial)
})
test('campos essenciais para validar, datas e ligações seguras', () => {
  for (const campo of [
    'titulo',
    'entidade',
    'data',
    'setor',
    'risco',
    'certeza',
    'factos',
    'impacto',
    'empresa',
    'utilizador',
    'agora',
  ]) {
    assert.throws(() => validar({ ...exemplo, [campo]: '' }), ErroEditorial)
  }
  for (const data of ['2025-02-29', '2099-01-01', '30/10/2021'])
    assert.throws(() => validar({ ...exemplo, data }), ErroEditorial)
  assert.throws(() => validar({ ...exemplo, fontes: [] }), ErroEditorial)
  assert.throws(() => validar({ ...exemplo, dados: [] }), ErroEditorial)
  for (const canal of [
    'http://example.org/',
    'https://utilizador@example.org',
    'javascript:void(0)',
    'https://127.0.0.1/',
    'https://localhost',
    'https://example.org:8080/',
  ]) {
    assert.throws(() => validar({ ...exemplo, canal }, false), ErroEditorial)
    assert.throws(() => validar({ ...exemplo, fontes: [canal] }), ErroEditorial)
  }
})
test('pesquisa portuguesa, filtros cumulativos e sugestão de gralhas', () => {
  const lista = [{ ...exemplo, id: 'evora', publicada: '2022-10-12' }]
  for (const q of [
    'ÉVORA associacao',
    'numero de contribuinte',
    'telemóvel',
    'correio eletrónico',
    'correio electrónico',
    'e-mail, NIF',
  ]) {
    const p = new URLSearchParams({
      q,
      ano: '2022',
      risco: exemplo.risco,
      setor: exemplo.setor,
      dados: 'NIF',
    })
    assert.equal(filtrar(lista, p).length, 1, q)
    p.set('ano', '2021')
    assert.equal(filtrar(lista, p).length, 0)
  }
  assert.equal(parecidos('Wroten', [{ id: 'worten', nombre: 'Worten' }])[0]?.nombre, 'Worten')
})
test('guardar invalida a aprovação, um conflito não altera o histórico', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const id = criar(db, exemplo, 'autor')
  const decidir = (versao: number, acao: string) =>
    alterar(db, id, versao, 'revisor', { acao, conferido: true, ficha: exemplo })
  decidir(1, 'rever')
  decidir(2, 'aprovar')
  assert.throws(() => decidir(2, 'aprovar'), ErroEditorial)
  decidir(3, 'guardar')
  assert.throws(() => decidir(4, 'publicar'), ErroEditorial)
  assert.equal(obter(db, id)?.estado, 'Rascunho')
  assert.equal(publicadas(db).length, 0)
  assert.deepEqual(
    historico(db, id).map((h) => h.autor),
    ['revisor', 'revisor', 'revisor', 'autor'],
  )
})
test('sessões expiram e a alteração de credenciais revoga o acesso', async (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const segredo = randomUUID()
  await assert.rejects(definirConta(db, 'teste', 'curta'))
  await definirConta(db, 'teste', segredo)
  const token = await entrar(db, 'teste', segredo, 'local')
  assert.ok(token && sessao(db, token))
  db.exec('UPDATE sessoes SET expira=0')
  assert.equal(sessao(db, token), undefined)
  const novo = await entrar(db, 'teste', segredo, 'local')
  assert.ok(novo && sessao(db, novo))
  await definirConta(db, 'teste', randomUUID())
  assert.equal(sessao(db, novo), undefined)
})
test('o limite de tentativas aplica-se por origem e por conta', async (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const longo = 'x'.repeat(257)
  for (let i = 0; i < 8; i++) assert.equal(await entrar(db, 'editor', longo, 'local'), null)
  await assert.rejects(entrar(db, 'editor', longo, 'outra'), Limite)
  await assert.rejects(entrar(db, 'outro', longo, 'local'), Limite)
})
