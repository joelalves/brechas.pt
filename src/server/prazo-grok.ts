import type { Base } from './db.ts'
import type { RevisaoGrok } from './revisao-grok.ts'

export const diasGrok = 14
export const prazoGrok = diasGrok * 86400000
type Rececao = { instante: number; primeiraRececao?: number }
export const recebidaGrok = (c: Rececao) => c.primeiraRececao ?? c.instante
export const limiteGrok = (c: Rececao) => recebidaGrok(c) + prazoGrok

// Nunca delegar a decisão ao remetente. Uma alegação marcada como confirmada
// pelo Grok não substitui a leitura do agente interno.
export const semProvaGrok = (estado: RevisaoGrok['estado']) =>
  estado === 'pendente' || estado === 'indisponivel' || estado === 'adiada'

function existe(db: Base, tabela: string) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(tabela)
}

// Antes de substituir um parecer ou de invalidá-lo por uma correção, guardar
// o último parecer com informação editorial. Uma falha posterior na fonte
// não pode fazer desaparecer uma prova, desmentido ou contradição da fila.
export function preservarParecerGrok(db: Base, ids: string[]) {
  if (!ids.length || !existe(db, 'verificacoes_grok')) return
  db.exec(`CREATE TABLE IF NOT EXISTS grok_parecer_editorial (
    id TEXT PRIMARY KEY REFERENCES pistas(id) ON DELETE CASCADE,
    quando TEXT NOT NULL, estado TEXT NOT NULL, fontes TEXT NOT NULL CHECK(json_valid(fontes))
  ) STRICT, WITHOUT ROWID`)
  db.prepare(
    `INSERT INTO grok_parecer_editorial(id,quando,estado,fontes)
    SELECT v.id,v.quando,v.estado,v.fontes FROM verificacoes_grok v JOIN triagem_pistas t USING(id)
    WHERE t.canal='grok' AND t.motivo IS NULL AND v.id IN (SELECT value FROM json_each(?))
      AND v.estado IN ('oficial','cruzada','parcial','negativa','conflito')
    ON CONFLICT(id) DO UPDATE SET quando=excluded.quando,estado=excluded.estado,fontes=excluded.fontes
      WHERE grok_parecer_editorial.quando < excluded.quando`,
  ).run(JSON.stringify(ids))
}

export function pareceresPreservadosGrok(db: Base, ids: string[]) {
  const mapa = new Map<string, RevisaoGrok>()
  if (!ids.length || !existe(db, 'grok_parecer_editorial')) return mapa
  const ler = db.prepare('SELECT * FROM grok_parecer_editorial WHERE id IN (SELECT value FROM json_each(?))')
  for (const r of ler.all(JSON.stringify(ids))) {
    const id = String(r.id)
    mapa.set(id, {
      id,
      estado: String(r.estado) as RevisaoGrok['estado'],
      quando: String(r.quando),
      fontes: JSON.parse(String(r.fontes)),
    })
  }
  return mapa
}
