import { deflateSync, inflateSync } from 'node:zlib'
import catalogo from '../../docs/brechas-pt-fontes.json' with { type: 'json' }
import { transacao, type Base } from './db.ts'

// Compactar, no máximo, um lote por ronda. Só migram os títulos e as referências.
// Mantêm-se no registo original o ID, data, estado e a relação com triagem_pistas.
const tamanho = 128
const limite = 1024 * 1024
type Conteudo = { id: string; titulo: string; fonte: string }

export function compactarPistas(db: Base) {
  if (db.isTransaction) guardarLote(db)
  else transacao(db, () => guardarLote(db))
}

function guardarLote(db: Base) {
  // O arquivo comprimido não precisa de ser desfeito a cada ronda para
  // acompanhar as referências recentes que ainda podem ser reabertas.
  const triagem = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='triagem_pistas'").get()
  const filtro =
    "arquivada=1 AND fonte<>''" +
    (triagem
      ? " AND (data < ? OR id NOT IN (SELECT id FROM triagem_pistas WHERE motivo='semEvidencia'))"
      : '')
  const parametros = triagem
    ? [new Date(Date.now() - catalogo.dias_recentes * 86400000).toISOString().slice(0, 10)]
    : []
  if (!db.prepare(`SELECT 1 FROM pistas WHERE ${filtro} LIMIT 1 OFFSET ?`).get(...parametros, tamanho - 1))
    return
  const campos = db
    .prepare('PRAGMA table_info(pistas)')
    .all()
    .map((c) => c.name)
    .join(',')
  const original = 'id,titulo,data,fonte,arquivada'
  if (campos !== original && campos !== original + ',lote') return
  const linhas = db
    .prepare(`SELECT id,titulo,fonte FROM pistas WHERE ${filtro} LIMIT ?`)
    .all(...parametros, tamanho)
  if (linhas.length !== tamanho) return
  const texto = Buffer.from(JSON.stringify(linhas))
  if (texto.length > limite) return
  const dados = deflateSync(texto, { level: 3 })
  if (dados.length >= texto.length) return
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='arquivo_pistas'").get()) {
    db.exec(`CREATE TABLE arquivo_pistas (lote INTEGER PRIMARY KEY,dados BLOB NOT NULL) STRICT;
        ALTER TABLE pistas ADD COLUMN lote INTEGER REFERENCES arquivo_pistas(lote)`)
  }
  const lote = db.prepare('INSERT INTO arquivo_pistas(dados) VALUES (?)').run(dados).lastInsertRowid
  // Reagrupar as linhas compactas para reutilizar páginas nas bases antigas com rowid.
  // A relação com a triagem usa a chave estável id, preservada na mesma instrução.
  const resultado = db
    .prepare(
      `INSERT OR REPLACE INTO pistas(id,titulo,data,fonte,arquivada,lote)
      SELECT id,'',data,'',1,? FROM pistas
      WHERE arquivada=1 AND lote IS NULL AND id IN (SELECT value FROM json_each(?))`,
    )
    .run(lote, JSON.stringify(linhas.map((l) => l.id)))
  if (resultado.changes !== tamanho) throw new Error('Arquivo de pistas alterado durante a compactação.')
}

// Recuperação local, sem alterar decisões ou reabrir pistas arquivadas.
export function restaurarLotePistas(db: Base, lote: number) {
  return transacao(db, () => {
    const dados = db.prepare('SELECT dados FROM arquivo_pistas WHERE lote=?').get(lote)?.dados
    if (!(dados instanceof Uint8Array)) return 0
    const pistas: Conteudo[] = JSON.parse(inflateSync(dados, { maxOutputLength: limite }).toString('utf8'))
    const restaurar = db.prepare(`UPDATE pistas SET titulo=?,fonte=?,lote=NULL
      WHERE arquivada=1 AND id=? AND lote=?`)
    for (const p of pistas) {
      if (!restaurar.run(p.titulo, p.fonte, p.id, lote).changes)
        throw new Error('Lote de pistas inconsistente.')
    }
    db.prepare('DELETE FROM arquivo_pistas WHERE lote=?').run(lote)
    return pistas.length
  })
}
