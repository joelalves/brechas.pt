import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir, indexarPainel, tamanhoBase } from '../src/server/db.ts'
import { paginaPainel, painel } from '../src/server/editorial.ts'
import { instante } from '../src/data/registro.ts'
import { normalizar } from '../src/data/busqueda.ts'
import { amostra } from '../scripts/amostra.ts'

test('painel aplica estado e pesquisa antes de paginar e conserva o arquivo integral do agente', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const pedir = (s = '') => paginaPainel(db, new URLSearchParams(s))
  assert.equal(pedir().lista.length, 0)
  const inserir = db.prepare('INSERT INTO fichas(id,estado,versao,atualizada,trabalho) VALUES(?,?,1,?,?)')
  for (let i = 0; i < 111; i++) {
    const ficha = {
      ...amostra[0],
      entidade: i % 3 ? 'Edição de Évora' : 'Porto',
      titulo: i === 40 ? 'Teste 100%_local' : 'Notícia ' + i,
    }
    inserir.run(
      'caso-' + i,
      i % 2 ? 'Rascunho' : 'Por validar',
      '2026-03-01T10:00:00Z',
      JSON.stringify(ficha),
    )
  }
  const tudo = painel(db)
  assert.equal(tudo.length, 111)
  const primeira = pedir()
  assert.deepEqual(primeira.lista, tudo.slice(0, 25))
  assert.deepEqual(pedir('q=+++&pagina=2').lista, tudo.slice(25, 50))
  assert.deepEqual(pedir('pagina=99999').lista, tudo.slice(100))
  for (const pagina of ['-2', '0', '1.5', '2x', 'Infinity'])
    assert.deepEqual(pedir('pagina=' + pagina).lista, primeira.lista)
  const pesquisa = 'estado=Por+validar&q=++edicao+de+EVORA++'
  const filtradas = tudo.filter(
    (r) => r.estado === 'Por validar' && normalizar(r.trabalho.entidade).includes('edicao de evora'),
  )
  const a = pedir(pesquisa)
  const b = pedir(pesquisa + '&pagina=2')
  assert.equal(a.pagina.paginas, 2)
  assert.equal(a.pagina.total, filtradas.length)
  assert.equal(a.total, 111)
  assert.equal(a.contagens.get('Por validar'), 56)
  assert.equal(b.contagens.get('Rascunho'), 55)
  assert.deepEqual([...a.lista, ...b.lista], filtradas)
  assert.deepEqual(
    pedir('q=%25_').lista.map((r) => r.id),
    ['caso-40'],
  )
  assert.deepEqual(pedir("estado=' OR 1=1 --").lista, [])
  assert.deepEqual(pedir('q=inexistente').lista, [])
  assert.equal(pedir('q=' + 'a'.repeat(140)).q.length, 100)
  assert.equal(painel(db).length, 111)
})

test('formatação do painel preserva a hora de Lisboa na mudança de hora', () => {
  for (const iso of ['2026-03-29T00:59:59Z', '2026-03-29T01:00:00Z', '2026-10-25T01:00:00Z', '']) {
    assert.equal(
      instante(iso),
      new Date(iso).toLocaleString('pt-PT', {
        timeZone: 'Europe/Lisbon',
        dateStyle: 'short',
        timeStyle: 'short',
      }),
    )
  }
})

test('índices do painel evitam ordenações temporárias sem alterar empates nem crescer junto ao limite', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const inserir = db.prepare(
    "INSERT INTO fichas(id,estado,versao,atualizada,trabalho) VALUES(?,'Publicada',1,?,?)",
  )
  for (let i = 0; i < 80; i++) inserir.run('caso-' + i, '2026-03-01T10:00:00Z', JSON.stringify(amostra[0]))
  const consultar = () => paginaPainel(db, new URLSearchParams('estado=Publicada&pagina=2')).lista
  const ordem = consultar()
  indexarPainel(db)
  const bytes = tamanhoBase(db)
  indexarPainel(db)
  assert.equal(bytes, db.serialize().length)
  assert.deepEqual(consultar(), ordem)
  for (const condicao of ['', "WHERE estado='Publicada'"]) {
    const plano = db
      .prepare(
        `EXPLAIN QUERY PLAN SELECT id FROM fichas ${condicao} ORDER BY atualizada DESC,rowid DESC LIMIT 25`,
      )
      .all()
    assert.ok(plano.some((p) => String(p.detail).includes('INDEX fichas_')))
    assert.ok(plano.every((p) => !String(p.detail).includes('TEMP B-TREE')))
  }
  const cheia = abrir(':memory:')
  t.after(() => cheia.close())
  cheia.exec('CREATE TABLE carga(dados BLOB);INSERT INTO carga VALUES(zeroblob(6291456))')
  const original = tamanhoBase(cheia)
  indexarPainel(cheia)
  assert.equal(tamanhoBase(cheia), original)
  assert.equal(cheia.prepare("SELECT 1 FROM sqlite_master WHERE name='fichas_data'").get(), undefined)
})
