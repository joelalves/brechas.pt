import { normalizar } from '../data/busqueda.ts'
import type { Base } from './db.ts'
import { referenciaEditorial } from './referencias-pistas.ts'
import type { Pista } from './pistas.ts'
import { paginacao } from '../data/paginacao.ts'

export const razoes = {
  fonte: 'A ficha já cita esta referência',
  contexto: 'Entidade, datas próximas e detalhes do incidente coincidentes',
}
type Motivo = keyof typeof razoes
type Sinal = Pista & { entidade?: string; resumo?: string; outras?: string[]; incidente?: string }
type Alvo = {
  id: string
  entidade: string
  titulo: string
  data: string
  incidente?: string
  fontes: string[]
}

const limpar = (s: string) =>
  normalizar(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bccdr (?:do )?centro\b/g, 'ccdrc')
    .replace(/\bdominios pt\b/g, 'dominiospt')
    .replace(/\b(?:s a|sa|lda|unipessoal|sgps|plc|ltd|portugal)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const contem = (texto: string, nome: string) => (' ' + texto + ' ').includes(' ' + nome + ' ')
const proximas = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * 86400000
const generico =
  /^(grupo|empresa|banco|seguradora|hospital|municipio|instituicao|universidade|servico|dados|clientes|entidade|organizacao|nacional|grupo empresarial|desconhecid[oa])$/
function nomeUtil(s: string) {
  return s.length >= 4 && /[a-z]/.test(s) && !generico.test(s)
}

// Uma categoria genérica ou uma coincidência de nomes não identifica o incidente.
function pormenores(s: string) {
  return [
    /\bransomware\b/,
    /\bsql\b/,
    /\bwasp\b/,
    /\b(?:eletricidade|energia eletrica)\b/,
    /\bgas\b/,
    /\b(?:clientes?|consumidores?)\b/,
    /\b(?:colaboradores|funcionarios|trabalhadores)\b/,
    /\b(?:fornecedor|fornecedores|prestador|subcontratante)\b/,
    /\b(?:plataforma externa|terceiros)\b/,
    /\b(?:exposicao|extracao|exfiltracao|fuga|expostos|roubo|divulgacao|leak)\b/,
    /\b(?:acesso (?:nao autorizado|indevido)|acedeu|intrusao)\b/,
    /\b(?:nif|contribuinte)\b/,
    /\b(?:credenciais|palavras passe|passwords)\b/,
    /\b(?:d[d]?os|indisponibilidade|interrupcao)\b/,
    /\b(?:contabilidade|contabilistic[ao]s?)\b/,
    /\b(?:moradas|enderecos postais)\b/,
    /\b(?:dados pessoais|personal data)\b/,
  ].map((r) => r.test(s))
}

export function correspondencia(alvos: Alvo[]) {
  const porFonte = new Map<string, Set<string>>()
  const fichas = alvos.map((f) => {
    for (const url of f.fontes) {
      const k = referenciaEditorial(url)
      if (!k) continue
      if (!porFonte.has(k)) porFonte.set(k, new Set())
      porFonte.get(k)!.add(f.id)
    }
    const nome = limpar(f.entidade)
    return { ...f, nome, detalhes: pormenores(limpar(f.titulo)) }
  })
  return (s: Sinal): { ficha: string; motivo: Motivo } | undefined => {
    const certas = new Set<string>()
    for (const url of [s.fonte, ...(s.outras ?? [])]) {
      const k = referenciaEditorial(url)
      if (k) for (const id of porFonte.get(k) ?? []) certas.add(id)
    }
    if (certas.size > 1) return
    if (certas.size === 1) return { ficha: [...certas][0], motivo: 'fonte' }
    const declarado = limpar(s.entidade ?? '')
    const texto = limpar(s.titulo + ' ' + (s.resumo ?? ''))
    const detalhes = pormenores(texto)
    const possiveis = fichas.filter((f) => {
      if (!nomeUtil(f.nome) || !proximas(f.data, s.data)) return false
      if (f.incidente && s.incidente && f.incidente !== s.incidente) return false
      if (declarado && ![f.nome, 'grupo ' + f.nome, 'seguradora ' + f.nome].includes(declarado)) return false
      if (!contem(texto, f.nome) && declarado !== f.nome) return false
      return true
    })
    if (possiveis.length !== 1) return
    const f = possiveis[0]
    const comuns = detalhes.filter((v, i) => v && f.detalhes[i]).length
    if (comuns < 2 && !(comuns === 1 && f.incidente && f.incidente === s.incidente)) return
    return { ficha: f.id, motivo: 'contexto' }
  }
}

function existe(db: Base, t: string) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t)
}

// Esta relação é editorial e privada. Recalcular com a versão corrente no fim
// da transação. Nunca usar o texto de um rascunho numa consulta externa.
export function associarPistas(db: Base, apenasGrok = false) {
  if (!existe(db, 'pistas') || !existe(db, 'triagem_pistas')) return 0
  const contexto = existe(db, 'grok_contexto_v2')
  const abertas = db
    .prepare(
      `SELECT p.id,p.fonte,p.titulo,p.data,${contexto ? 'c.dados' : 'NULL'} AS contexto
    FROM pistas p LEFT JOIN triagem_pistas t USING(id)
    ${contexto ? 'LEFT JOIN grok_contexto_v2 c USING(id)' : ''}
    WHERE p.arquivada=0 AND t.motivo IS NULL ${apenasGrok ? "AND t.canal='grok'" : ''}`,
    )
    .all()
  if (!abertas.length) return 0
  const alvos = db
    .prepare(
      `SELECT id,trabalho->>'$.entidade' AS entidade,trabalho->>'$.titulo' AS titulo,
    trabalho->>'$.data' AS data,trabalho->>'$.incidente' AS incidente,trabalho->'$.fontes' AS fontes
    FROM fichas WHERE estado NOT IN ('Retirada','Rejeitada')`,
    )
    .all()
    .map((row) => ({
      id: String(row.id),
      entidade: String(row.entidade ?? ''),
      titulo: String(row.titulo ?? ''),
      data: String(row.data ?? ''),
      incidente: row.incidente ? String(row.incidente) : undefined,
      fontes: JSON.parse(String(row.fontes ?? '[]')) as string[],
    }))
  const resolver = correspondencia(alvos)
  db.exec(`CREATE TABLE IF NOT EXISTS associacoes_pistas (
    pista TEXT PRIMARY KEY REFERENCES pistas(id) ON DELETE CASCADE,
    ficha TEXT NOT NULL REFERENCES fichas(id) ON DELETE CASCADE,
    motivo TEXT NOT NULL CHECK(motivo IN ('fonte','contexto')),
    titulo TEXT NOT NULL, fonte TEXT NOT NULL, quando TEXT NOT NULL
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS pistas_por_ficha ON associacoes_pistas(ficha,quando DESC)`)
  const guardar =
    db.prepare(`INSERT INTO associacoes_pistas(pista,ficha,motivo,titulo,fonte,quando) VALUES(?,?,?,?,?,?)
    ON CONFLICT(pista) DO UPDATE SET ficha=excluded.ficha,motivo=excluded.motivo,
      titulo=excluded.titulo,fonte=excluded.fonte,quando=excluded.quando
    WHERE ficha<>excluded.ficha OR motivo<>excluded.motivo OR titulo<>excluded.titulo OR fonte<>excluded.fonte`)
  const remover = db.prepare('DELETE FROM associacoes_pistas WHERE pista=?')
  const quando = new Date().toISOString()
  let novas = 0
  for (const p of abertas) {
    const c = p.contexto ? JSON.parse(String(p.contexto)).dados : undefined
    const v = resolver({
      id: String(p.id),
      titulo: String(p.titulo),
      data: String(p.data),
      fonte: String(p.fonte),
      entidade: c?.organisation,
      resumo: c?.summary,
      incidente: c?.incident_date,
      outras: c?.sources?.map((s: { url: string }) => s.url),
    })
    if (!v) {
      remover.run(p.id)
      continue
    }
    if (guardar.run(p.id, v.ficha, v.motivo, p.titulo, p.fonte, quando).changes) novas++
  }
  return novas
}

const base = ` FROM associacoes_pistas a JOIN fichas f ON f.id=a.ficha JOIN pistas p ON p.id=a.pista
  WHERE f.estado NOT IN ('Retirada','Rejeitada')`
export function fichasDasPistas(db: Base, ids: string[]) {
  const mapa = new Map<string, { id: string; titulo: string; estado: string; motivo: string }>()
  if (!ids.length || !existe(db, 'associacoes_pistas')) return mapa
  for (const r of db
    .prepare(
      `SELECT a.pista,a.ficha,a.motivo,f.estado,f.trabalho->>'$.titulo' AS titulo` +
        base +
        ' AND a.pista IN (SELECT value FROM json_each(?))',
    )
    .all(JSON.stringify(ids))) {
    mapa.set(String(r.pista), {
      id: String(r.ficha),
      titulo: String(r.titulo),
      estado: String(r.estado),
      motivo: razoes[r.motivo as Motivo],
    })
  }
  return mapa
}
export function pistasAssociadas(db: Base, numero: string | null, ficha?: string) {
  const filtro = base + (ficha ? ' AND a.ficha=?' : '')
  const parametros = ficha ? [ficha] : []
  const total = existe(db, 'associacoes_pistas')
    ? Number(db.prepare('SELECT count(*) AS n' + filtro).get(...parametros)!.n)
    : 0
  const pagina = paginacao(total, numero, 25)
  const pistas = total
    ? db
        .prepare(
          `SELECT a.pista,a.titulo,a.fonte,p.data,p.arquivada,a.motivo` +
            filtro +
            ' ORDER BY a.quando DESC,a.pista LIMIT ? OFFSET ?',
        )
        .all(...parametros, pagina.fim - pagina.inicio, pagina.inicio)
        .map((r) => ({
          id: String(r.pista),
          titulo: String(r.titulo),
          fonte: String(r.fonte),
          data: String(r.data),
          arquivada: !!r.arquivada,
          motivo: razoes[r.motivo as Motivo],
        }))
    : []
  return { pistas, pagina }
}
