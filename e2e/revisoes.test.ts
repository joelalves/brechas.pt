import assert from 'node:assert/strict'
import { test } from 'node:test'
import { abrir } from '../src/server/db.ts'
import { arquivo as novo, edicao } from '../src/server/arquivo.ts'
import { publicarAutomaticamente, publicadas, alterar, obter, historico } from '../src/server/editorial.ts'
import { atualizarArquivo, integrar } from '../src/server/recolha.ts'
import { revisoes } from '../src/server/atualizacao-20261230.ts'

function preparar() {
  const db = abrir(':memory:')
  db.exec('CREATE TABLE origens (chave TEXT PRIMARY KEY, ficha TEXT NOT NULL REFERENCES fichas(id)) STRICT')
  for (const rev of revisoes) {
    const f = novo.find(f => f.titulo === rev.antes.titulo)!
    const id = publicarAutomaticamente(db, f, undefined, '2026-12-29T12:00:00.000Z')!
    assert.equal(id, rev.id)
    alterar(db,id,1,'editor',{acao:'validar',conferido:true})
    // Reproduz a data de revisão pública lida em produção.
    db.prepare('UPDATE fichas SET atualizada=? WHERE id=?').run(rev.base,id)
    db.prepare('UPDATE historico SET instante=? WHERE ficha=? AND versao=2').run(rev.base,id)
  }
  return db
}
test('lote cria Repsol e reabre fichas validadas, conserva ID, publicação e versão anterior',()=>{
  const db=preparar()
  const antigas=publicadas(db)
  atualizarArquivo(db)
  const fichas=publicadas(db)
  const repsol=fichas.filter(f=>f.entidade==='Repsol Portugal')
  assert.equal(repsol.length,1);assert.equal(repsol[0].automatica,true)
  for(const rev of revisoes) {
    const f=fichas.find(f=>f.id===rev.id)!
    const anterior=antigas.find(f=>f.id===rev.id)!
    assert.equal(f.publicada, anterior.publicada)
    assert.equal(f.revista, rev.base)
    assert.equal(historico(db,f.id)[0].instante, edicao)
    assert.equal(f.automatica,true)
    assert.equal(obter(db,f.id)?.estado,'Por validar')
    assert.equal(historico(db,f.id)[0].acao,'Atualização automática')
    assert.equal(historico(db,f.id).length,3)
    const snapshot=db.prepare('SELECT anterior FROM revisoes_automaticas WHERE ficha=?').get(f.id)!
    assert.equal(JSON.parse(String(snapshot.anterior)).factos,anterior.factos)
  }
  assert.equal(atualizarArquivo(db),0)
  assert.deepEqual(publicadas(db),fichas)
  assert.equal(integrar(db,[],'diária').publicadas,0)
  assert.deepEqual(publicadas(db),fichas)
  db.close()
})
test('não altera fichas retiradas ou com edição concorrente',()=>{
  const db=preparar()
  const [a,b]=revisoes
  alterar(db,a.id,2,'editor',{acao:'retirar',motivo:'teste'})
  alterar(db,b.id,2,'editor',{acao:'guardar',ficha:{...obter(db,b.id)!.trabalho,titulo:'Título revisto'}})
  atualizarArquivo(db)
  assert.equal(obter(db,a.id)?.estado,'Retirada')
  assert.equal(obter(db,b.id)?.estado,'Rascunho')
  assert.equal(obter(db,b.id)?.trabalho.titulo,'Título revisto')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM revisoes_automaticas').get()!.n,0)
  db.close()
})
