import { createHash } from 'node:crypto'
import { normalizar } from '../data/busqueda.ts'
import type { Base } from './db.ts'
import type { Resultado } from './fontes.ts'

// As pesquisas aceitam apenas estes destinos. O link externo de cada história
// serve unicamente para ler o sufixo do domínio, sem fazer pedidos ao autor.
export const canaisPistas = [
  {
    nome: 'RansomFeed · Imediato',
    url: 'https://ransomfeed.it/rss.php',
    prefixo: '/',
    grupo: 'rf',
    completo: false,
  },
  {
    nome: 'RansomFeed · Completo',
    url: 'https://feeds.ransomfeed.it/rss-complete.php',
    prefixo: '/',
    grupo: 'rf',
    completo: true,
  },
  { nome: 'Hacker News · RSS', url: 'https://news.ycombinator.com/rss', prefixo: '/', grupo: 'hn' },
  {
    nome: 'Hacker News · Portugal',
    url: 'https://hn.algolia.com/api/v1/search_by_date?tags=story&query=Portugal&hitsPerPage=50',
    prefixo: '',
    grupo: 'hn',
  },
] as const
type CanalPistas = (typeof canaisPistas)[number]
export type GrupoPistas = CanalPistas['grupo']
export type Pista = { id: string; titulo: string; data: string; fonte: string }

export function referencia(link: string) {
  if (!URL.canParse(link)) return
  const u = new URL(link)
  if (u.username || u.password) return
  const rf =
    u.origin === 'https://ransomfeed.it' &&
    u.pathname === '/index.php' &&
    u.searchParams.get('page') === 'post_details'
  const hn = u.origin === 'https://news.ycombinator.com' && u.pathname === '/item'
  if (!rf && !hn) return
  const [numero, ...outros] = u.searchParams.getAll(rf ? 'id_post' : 'id')
  if (outros.length || !/^[1-9]\d{0,14}$/.test(numero)) return
  return rf
    ? { id: 'rf-' + numero, fonte: 'https://ransomfeed.it/index.php?page=post_details&id_post=' + numero }
    : { id: 'hn-' + numero, fonte: 'https://news.ycombinator.com/item?id=' + numero }
}

const incidente =
  /\b(?:ransomware|data (?:breach(?:es)?|leak(?:s|ed)?|expos(?:ure|ed)|theft)|(?:personal|customer|user) (?:records?|data) (?:stolen|exposed|leaked)|(?:leaks?|exposes?|stole|exfiltrated) (?:\w+ ){0,3}data|cyber[ -]?attacks?|security breach|hacked|fuga de (?:dados|informacao)|dados (?:pessoais )?(?:expostos|roubados|divulgados)|(?:exposicao|roubo|violacao) de dados|ciberataques?|ataque informatico|incidente de seguranca)\b/
const nexo =
  /\b(?:portugal|lisbon|lisboa|coimbra|algarve|azores|acores|oporto|porto(?! alegre| velho| rico| seguro)|aveiro|braga|ccdr[ -]?(?:c|centro)|(?:portuguese|portugues(?:a|as|es)?) (?:bank|business|company|companies|citizens|residents|government|hospital|airline|customers|users|university)|(?:empresa|banco|entidade|clientes|utilizadores|cidadaos) portugues(?:a|as|es)?)\b/
function dominioPT(link: unknown) {
  if (typeof link !== 'string' || !URL.canParse(link)) return false
  const u = new URL(link)
  return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password && u.hostname.endsWith('.pt')
}

export function analisarPistas(canal: CanalPistas, itens: unknown[], agora: number): Resultado {
  const candidatos = new Map<string, Pista>()
  const estrangeiras: string[] = []
  for (const item of itens) {
    if (!item || typeof item !== 'object') continue
    const v = item as Record<string, unknown>
    const api = canal.prefixo === ''
    if (
      api &&
      (!Array.isArray(v._tags) ||
        !v._tags.includes('story') ||
        typeof v.objectID !== 'string' ||
        !/^\d+$/.test(v.objectID))
    )
      continue
    const raw = api ? v.created_at : v.pubDate
    if (typeof raw !== 'string' || typeof v.title !== 'string') continue
    const ms = Date.parse(raw.replace(/ CET$/, ' +0100').replace(/ CEST$/, ' +0200'))
    if (!Number.isFinite(ms) || ms > agora || agora - ms > 30 * 86400000) continue
    const destino =
      canal.grupo === 'rf' ? v.link : api ? 'https://news.ycombinator.com/item?id=' + v.objectID : v.comments
    const ref = typeof destino === 'string' && referencia(destino)
    if (!ref || !ref.id.startsWith(canal.grupo + '-')) continue
    const titulo = v.title.replace(/\s+/g, ' ').trim()
    if (
      titulo.length < 2 ||
      titulo.length > 180 ||
      /[<>@\p{Cc}\p{Cf}]|https?:\/\/|(?:\d[ -]?){9}/iu.test(titulo)
    )
      continue
    const t = normalizar(titulo)
    if (canal.grupo === 'rf') {
      // O RSS imediato costuma omitir o país. A indicação explícita do
      // completo tem prioridade nas consultas em que chegam os dois.
      const desc =
        typeof v.description === 'string'
          ? v.description.replace(/<[^>]{0,800}>/g, '').replace(/\s+/g, ' ')
          : ''
      const pais = desc
        .match(/\bThe target comes from ([^.]{1,80})\./i)?.[1]
        ?.trim()
        .toLowerCase()
      if (pais && pais !== 'portugal') {
        if (!['n/d', 'unknown', 'n/a'].includes(pais)) estrangeiras.push(ref.id)
        continue
      }
      if (!pais && (canal.completo || !/(?:\bportugal\b|\bccdrc\b|^[a-z0-9.-]+\.pt$)/i.test(t))) continue
    } else {
      if (/^(?:show|ask|launch) hn\b/.test(t) || !incidente.test(t)) continue
      if (!nexo.test(t) && !dominioPT(api ? v.url : v.link)) continue
    }
    candidatos.set(ref.id, {
      ...ref,
      titulo,
      data: new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' }),
    })
  }
  return {
    nome: canal.nome,
    lidas: itens.length,
    selecionadas: [],
    falhou: false,
    pistas: [...candidatos.values()],
    estrangeiras,
  }
}

function identificadas(db: Base) {
  const ids = new Set<string>()
  const rows = db
    .prepare(
      "SELECT DISTINCT value FROM fichas, json_each(trabalho, '$.fontes') UNION SELECT DISTINCT value FROM fichas,json_each(visivel, '$.fontes')",
    )
    .all()
  for (const row of rows) {
    const ref = referencia(String(row.value))
    if (ref) ids.add(ref.id)
    else ids.add('pt-' + createHash('sha256').update(String(row.value)).digest('hex').slice(0, 32))
  }
  return ids
}
function existe(db: Base) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pistas'").get()
}
export function guardarPistas(
  db: Base,
  resultados: Resultado[],
  aoGuardar?: (r: Resultado, p: Pista) => void,
) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS pistas (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, data TEXT NOT NULL, fonte TEXT NOT NULL, arquivada INTEGER NOT NULL DEFAULT 0) STRICT',
  )
  const ignorar = identificadas(db)
  for (const r of resultados) for (const id of r.estrangeiras ?? []) ignorar.add(id)
  if (ignorar.size)
    db.prepare(
      'UPDATE pistas SET arquivada=1 WHERE arquivada=0 AND id IN (SELECT value FROM json_each(?))',
    ).run(JSON.stringify([...ignorar]))
  const inserir = db.prepare('INSERT OR IGNORE INTO pistas(id,titulo,data,fonte) VALUES(?,?,?,?)')
  let novas = 0
  for (const r of resultados) {
    if (r.falhou && !r.apenasVideos) continue
    for (const p of r.pistas ?? []) {
      if (r.apenasVideos && !/^https:\/\/www\.youtube\.com\/watch\?v=[a-zA-Z0-9_-]{11}$/.test(p.fonte))
        continue
      if (ignorar.has(p.id)) continue
      if (p.id.startsWith('pt-')) {
        if (
          !r.id ||
          !URL.canParse(p.fonte) ||
          new URL(p.fonte).protocol !== 'https:' ||
          p.id !== 'pt-' + createHash('sha256').update(p.fonte).digest('hex').slice(0, 32)
        )
          continue
      } else if (referencia(p.fonte)?.id !== p.id) continue
      if (inserir.run(p.id, p.titulo, p.data, p.fonte).changes) {
        novas++
        aoGuardar?.(r, p)
      }
    }
  }
  return novas
}

export function pistasPendentes(db: Base): Pista[] {
  if (!existe(db)) return []
  const rows = db
    .prepare('SELECT id,titulo,data,fonte FROM pistas WHERE arquivada=0 ORDER BY data DESC, id DESC')
    .all()
  const conhecidas = identificadas(db)
  return rows
    .filter((r) => !conhecidas.has(String(r.id)))
    .map((r) => ({
      id: String(r.id),
      titulo: String(r.titulo),
      data: String(r.data),
      fonte: String(r.fonte),
    }))
}
export function arquivarPista(db: Base, id: string) {
  return (
    existe(db) && !!db.prepare('UPDATE pistas SET arquivada=1 WHERE id=? AND arquivada=0').run(id).changes
  )
}
