import { createPublicKey, createHash, randomUUID } from 'node:crypto'
import { type Base, transacao } from './db.ts'

export interface Aviso {
  id: string
  instante: string
  chave: string
  pacote: string
}
const definir = (db: Base) =>
  db.exec(
    'CREATE TABLE IF NOT EXISTS canal_avisos (id INTEGER PRIMARY KEY CHECK(id=1), publica TEXT NOT NULL, marca TEXT NOT NULL) STRICT;' +
      'CREATE TABLE IF NOT EXISTS avisos (id TEXT PRIMARY KEY, instante TEXT NOT NULL, chave TEXT NOT NULL, pacote TEXT NOT NULL) STRICT;',
  )
export function canal(db: Base) {
  definir(db)
  return db.prepare('SELECT publica,marca FROM canal_avisos WHERE id=1').get() as
    { publica: string; marca: string } | undefined
}
export function caixa(db: Base) {
  definir(db)
  return db
    .prepare('SELECT id,instante,chave,pacote FROM avisos ORDER BY instante DESC')
    .all() as unknown as Aviso[]
}
export function gerir(db: Base, form: URLSearchParams) {
  definir(db)
  const acao = form.get('acao')
  if (acao === 'ativar' && form.get('confirmar') === 'sim') {
    const publica = form.get('publica') || ''
    if (!/^[a-zA-Z0-9+/]{550,650}={0,2}$/.test(publica)) return false
    try {
      const key = createPublicKey({ key: Buffer.from(publica, 'base64'), format: 'der', type: 'spki' })
      if (
        key.asymmetricKeyType !== 'rsa' ||
        key.asymmetricKeyDetails?.modulusLength !== 3072 ||
        key.asymmetricKeyDetails.publicExponent !== 65537n ||
        key.export({ format: 'der', type: 'spki' }).toString('base64') !== publica
      )
        return false
    } catch {
      return false
    }
    const marca = createHash('sha256').update(publica).digest('hex')
    return !!db.prepare('INSERT OR IGNORE INTO canal_avisos VALUES (1,?,?)').run(publica, marca).changes
  }
  if (acao === 'desativar')
    return !!db.prepare('DELETE FROM canal_avisos WHERE id=1 AND marca=?').run(form.get('marca')).changes
  if (acao === 'apagar' && form.get('confirmar') === 'sim')
    return !!db.prepare('DELETE FROM avisos WHERE id=?').run(form.get('id')).changes
  return false
}
function base64(v: unknown, min: number, max: number) {
  if (typeof v !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(v)) return false
  const bytes = Buffer.from(v, 'base64')
  return bytes.length >= min && bytes.length <= max && bytes.toString('base64') === v
}
// O servidor nunca recebe a chave privada. Só aceita o formato de transporte do formulário.
export function receber(db: Base, v: unknown) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 400
  const { marca, iv, chave, texto } = v as Record<string, unknown>
  if (!base64(iv, 12, 12) || !base64(chave, 384, 384) || !base64(texto, 36, 12016)) return 400
  const ativa = canal(db)
  if (!ativa || marca !== ativa.marca) return 409
  return transacao(db, () => {
    const limites = db
      .prepare(
        'SELECT COUNT(*) AS n, COUNT(*) FILTER(WHERE instante>=?) AS minuto, COUNT(*) FILTER(WHERE instante>=?) AS dia FROM avisos',
      )
      .get(new Date(Date.now() - 60000).toISOString(), new Date(Date.now() - 86400000).toISOString())!
    if (Number(limites.n) >= 100 || Number(limites.minuto) >= 5 || Number(limites.dia) >= 40) return 429
    db.prepare('INSERT INTO avisos VALUES(?,?,?,?)').run(
      randomUUID(),
      new Date().toISOString(),
      ativa.marca,
      JSON.stringify({ iv, chave, texto }),
    )
    return 201
  })
}
