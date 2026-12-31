import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Base } from './db.ts'

// A chave é exclusiva da réplica, tem uma só finalidade e não é uma sessão do editor.
const resumo = (valor: string) => createHash('sha256').update(valor).digest()
export const limiteGrok = 45
export function emitirChaveGrok(db: Base, escrita: boolean) {
  const chave = 'bpt_dev_' + randomBytes(32).toString('base64url')
  db.exec(`CREATE TABLE IF NOT EXISTS acesso_grok (
    id INTEGER PRIMARY KEY CHECK(id=1), resumo BLOB NOT NULL, expira INTEGER NOT NULL,
    escrita INTEGER NOT NULL, inseridas INTEGER NOT NULL DEFAULT 0
  ) STRICT`)
  db.prepare('INSERT OR REPLACE INTO acesso_grok(id,resumo,expira,escrita) VALUES(1,?,?,?)').run(
    resumo(chave),
    Date.now() + 24 * 3600_000,
    Number(escrita),
  )
  return chave
}

function existe(db: Base) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='acesso_grok'").get()
}
export function revogarGrok(db: Base) {
  if (existe(db)) db.exec('DELETE FROM acesso_grok')
}
export function estadoGrok(db: Base) {
  if (!existe(db)) return
  const v = db.prepare('SELECT expira,escrita,inseridas FROM acesso_grok WHERE expira>?').get(Date.now())
  if (v) return { expira: Number(v.expira), escrita: v.escrita === 1, inseridas: Number(v.inseridas) }
}

export function obterChaveGrok(h: Headers) {
  const bearer = h.get('authorization')
  const apiKey = h.get('x-api-key')
  if (bearer !== null && apiKey !== null) return
  const valor = bearer !== null ? /^Bearer (.+)$/i.exec(bearer)?.[1] : apiKey
  if (valor && /^bpt_dev_[a-zA-Z0-9_-]{43}$/.test(valor)) return valor
}

export function autorizarGrok(db: Base, chave: string) {
  if (!existe(db)) return
  const v = db.prepare('SELECT resumo,escrita,inseridas FROM acesso_grok WHERE expira>?').get(Date.now())
  if (v?.resumo instanceof Uint8Array && v.resumo.length === 32 && timingSafeEqual(resumo(chave), v.resumo))
    return { escrita: v.escrita === 1, inseridas: Number(v.inseridas) }
}

export function contabilizarGrok(db: Base, n: number) {
  const ok = db
    .prepare('UPDATE acesso_grok SET inseridas=inseridas+? WHERE escrita=1 AND expira>? AND inseridas+?<=?')
    .run(n, Date.now(), n, limiteGrok)
  if (ok.changes !== 1) throw Error('Acesso indisponível')
}
