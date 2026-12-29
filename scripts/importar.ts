import { base } from '../src/server/db.ts'
import { criar, painel } from '../src/server/editorial.ts'
import { amostra } from './amostra.ts'
const db = base()
const existentes = painel(db).map((r) => r.trabalho)
let total = 0
for (const f of amostra) {
  if (existentes.some((x) => x.entidade === f.entidade && x.data === f.data)) continue
  criar(db, f, 'importação')
  total++
}
console.log('Rascunhos importados — ' + total + '. A próxima recolha publica as fichas iniciais intactas.')
