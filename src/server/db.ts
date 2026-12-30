import { LIMITE_BLOB } from './limite-blob.ts'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export function abrir(nome: string) {
  if (nome !== ':memory:') mkdirSync(dirname(resolve(nome)), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(nome)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS contas (
      nome TEXT PRIMARY KEY, sal TEXT NOT NULL, derivado TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessoes (
      id TEXT PRIMARY KEY, conta TEXT NOT NULL REFERENCES contas(nome) ON DELETE CASCADE,
      csrf TEXT NOT NULL, expira INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tentativas (
      chave TEXT PRIMARY KEY, numero INTEGER NOT NULL, ate INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS fichas (
      id TEXT PRIMARY KEY, estado TEXT NOT NULL, versao INTEGER NOT NULL,
      trabalho TEXT NOT NULL CHECK(json_valid(trabalho)), atualizada TEXT NOT NULL,
      visivel TEXT CHECK(visivel IS NULL OR json_valid(visivel)), publicada TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS historico (
      seq INTEGER PRIMARY KEY, ficha TEXT NOT NULL REFERENCES fichas(id),
      versao INTEGER NOT NULL, autor TEXT NOT NULL, instante TEXT NOT NULL,
      acao TEXT NOT NULL, motivo TEXT NOT NULL, UNIQUE(ficha,versao)
    ) STRICT;
  `)
  if (nome !== ':memory:') indexarPainel(db)
  return db
}
export type Base = ReturnType<typeof abrir>
let conexao: Base | undefined
export function base() {
  return (conexao ??= abrir(process.env.BRECHAS_DB || 'var/brechas.sqlite'))
}
export function transacao<T>(db: Base, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// O tamanho lógico inclui páginas livres e não exige serializar uma segunda cópia.
export function tamanhoBase(db: DatabaseSync) {
  return Number(
    db.prepare('SELECT page_size * page_count AS bytes FROM pragma_page_size, pragma_page_count').get()!
      .bytes,
  )
}

// O índice ascendente permite ao SQLite percorrer data e rowid em ordem inversa.
// No Blob, instalar apenas numa escrita que já iria persistir, nunca numa leitura.
export function indexarPainel(db: DatabaseSync) {
  const instalados = db
    .prepare(
      "SELECT count(*) AS n FROM sqlite_master WHERE type='index' AND name IN ('fichas_data','fichas_estado_data')",
    )
    .get()
  if (instalados?.n === 2 || tamanhoBase(db) >= LIMITE_BLOB * 0.75) return
  db.exec('SAVEPOINT indices_painel')
  try {
    db.exec(`CREATE INDEX IF NOT EXISTS fichas_data ON fichas(atualizada);
      CREATE INDEX IF NOT EXISTS fichas_estado_data ON fichas(estado,atualizada)`)
    if (tamanhoBase(db) >= LIMITE_BLOB * 0.75) db.exec('ROLLBACK TO indices_painel')
  } catch (erro) {
    db.exec('ROLLBACK TO indices_painel')
    throw erro
  } finally {
    db.exec('RELEASE indices_painel')
  }
}
