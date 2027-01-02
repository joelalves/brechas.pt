import { associarPistas } from './associacoes-pistas.ts'
import { createHash } from 'node:crypto'
import { compactarPistas } from './arquivo-pistas.ts'
import catalogo from '../../docs/brechas-pt-fontes.json' with { type: 'json' }
import { paginacao } from '../data/paginacao.ts'
import { normalizar } from '../data/busqueda.ts'
import type { Base } from './db.ts'
import type { Resultado } from './fontes.ts'

// As pesquisas aceitam apenas estes destinos. O link externo de cada história
// só permite comparar o domínio e a referência, sem fazer pedidos ao autor.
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
export type Pista = { id: string; titulo: string; data: string; fonte: string; artigo?: string }
export type PistaPendente = Pista & { canal?: string }
export type MotivoPendente = 'revisao_editorial' | 'aguarda_confirmacao' | 'fonte_indisponivel' | 'adiada'
export type PlanoPistas = {
  emLeitura: Set<string>
  analisadas: Set<string>
  irrelevantes: Set<string>
  semEvidencia?: Set<string>
  reabrir?: Set<string>
  semNovidade: Map<string, { ficha: string; versao: number }>
  motivos?: Map<string, MotivoPendente>
}
export type TriagemPistas = {
  analisadas: number
  arquivadas: number
  pendentes: number
  associadas: number
  semNovidade: number
  irrelevantes: number
  semEvidencia?: number
  prazoGrok?: number
  ligadas?: number
  reabertas?: number
  motivos?: Record<MotivoPendente, number>
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32)
export const idPublica = (url: string) => 'pt-' + hash(url)
// O endereço externo de uma discussão nunca é guardado nem visitado.
// Uma igualdade exata com uma fonte já publicada resolve a associação.
function chaveArtigo(v: unknown) {
  if (typeof v !== 'string' || v.length > 1000 || !URL.canParse(v)) return
  const u = new URL(v)
  if (u.protocol !== 'https:' || u.username || u.password || u.pathname.length < 10) return
  u.hash = ''
  for (const k of [...u.searchParams.keys()])
    if (/^(?:utm_\w+|fbclid|gclid)$/i.test(k)) u.searchParams.delete(k)
  return hash(u.href)
}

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
      ...(canal.grupo === 'hn' ? { artigo: chaveArtigo(api ? v.url : v.link) } : {}),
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
      `SELECT DISTINCT value FROM fichas f, json_each(trabalho, '$.fontes')
       WHERE NOT (f.estado='Rascunho' AND f.publicada IS NULL AND f.visivel IS NULL AND
         NOT EXISTS (SELECT 1 FROM historico ed WHERE ed.ficha=f.id AND ed.versao>1 AND ed.acao<>'Investigação privada') AND
         EXISTS (SELECT 1 FROM historico h WHERE h.ficha=f.id AND h.versao=1 AND h.autor='investigação automática'))
       UNION SELECT DISTINCT value FROM fichas,json_each(visivel, '$.fontes')`,
    )
    .all()
  for (const row of rows) {
    const ref = referencia(String(row.value))
    if (ref) ids.add(ref.id)
    else ids.add(idPublica(String(row.value)))
  }
  return ids
}
function existe(db: Base) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pistas'").get()
}

// O contexto é privado. Só o leitor do catálogo pode voltar a abrir uma referência.
// As filas anteriores à migração podem não ter o identificador do canal.
export function filaPistas(db: Base, agora = Date.now()) {
  const pendentes: PistaPendente[] = pistasPendentes(db)
  const triagem = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='triagem_pistas'").get()
  if (pendentes.length && triagem) {
    const canais = new Map(
      db
        .prepare(
          'SELECT id,canal FROM triagem_pistas WHERE motivo IS NULL AND id IN (SELECT value FROM json_each(?))',
        )
        .all(JSON.stringify(pendentes.map((p) => p.id)))
        .map((r) => [String(r.id), r.canal ? String(r.canal) : undefined]),
    )
    for (const p of pendentes) p.canal = canais.get(p.id)
  }
  // Uma única consulta às chaves candidatas, sem carregar o histórico inteiro.
  function arquivadas(ids: string[]) {
    if (!ids.length || !existe(db)) return new Set<string>()
    const linhas = db
      .prepare('SELECT id FROM pistas WHERE arquivada=1 AND id IN (SELECT value FROM json_each(?))')
      .all(JSON.stringify(ids))
    return new Set(linhas.map((r) => String(r.id)))
  }
  // Manter as negativas recentes fora da caixa de entrada. O leitor volta a
  // validar o canal e a origem, tal como faz com as pistas abertas.
  const desde = new Date(agora - catalogo.dias_recentes * 86400000).toISOString().slice(0, 10)
  const acompanhadas: PistaPendente[] = triagem
    ? db
        .prepare(
          "SELECT id, titulo, data, fonte, canal FROM triagem_pistas JOIN pistas USING(id) WHERE motivo='semEvidencia' AND arquivada=1 AND data >= ? AND fonte<>''",
        )
        .all(desde)
        .map((r) => ({ ...lerPista(r), canal: r.canal ? String(r.canal) : undefined }))
    : []
  return { pendentes, arquivadas, acompanhadas }
}

// Executar dentro da transação da ronda, antes de aplicar novas provas.
// Uma decisão manual ou uma pista já associada nunca são reabertas.
export function reabrirPistas(db: Base, ids?: Set<string>) {
  if (!ids?.size) return 0
  const alterar = db.prepare(
    "UPDATE pistas SET arquivada=0 WHERE arquivada=1 AND id IN (SELECT id FROM triagem_pistas WHERE motivo='semEvidencia' AND id IN (SELECT value FROM json_each(?))) RETURNING id",
  )
  const abertas = alterar.all(JSON.stringify([...ids])).map((r) => String(r.id))
  if (abertas.length)
    db.prepare(
      'UPDATE triagem_pistas SET motivo=NULL, ronda=NULL WHERE id IN (SELECT value FROM json_each(?))',
    ).run(JSON.stringify(abertas))
  return abertas.length
}

// Resolver só após as escritas editoriais e na mesma transação. Não confiar
// numa versão da ficha que tenha mudado enquanto o leitor consultava os canais.
export function concluirPistas(
  db: Base,
  plano: PlanoPistas,
  ronda: string,
  expiradas?: ReadonlySet<string>,
): TriagemPistas {
  const analisadas = new Set<string>()
  const resumo: TriagemPistas = {
    analisadas: 0,
    arquivadas: 0,
    pendentes: 0,
    associadas: 0,
    semNovidade: 0,
    irrelevantes: 0,
  }
  const abertas = db
    .prepare('SELECT id,artigo,canal FROM pistas LEFT JOIN triagem_pistas USING(id) WHERE arquivada=0')
    .all()
  if (!abertas.length) {
    compactarPistas(db)
    return resumo
  }
  const ligadas = associarPistas(db)
  if (ligadas) resumo.ligadas = ligadas
  const associadas = identificadas(db)
  const versoes = new Map(
    plano.semNovidade.size
      ? db
          .prepare(
            `SELECT id,versao FROM fichas WHERE publicada IS NOT NULL
      AND estado IN ('Publicada','Por validar') AND json_remove(visivel,'$.automatica')=trabalho`,
          )
          .all()
          .map((row) => [String(row.id), Number(row.versao)] as const)
      : [],
  )
  const encerrar = db.prepare('UPDATE pistas SET arquivada=1 WHERE id=? AND arquivada=0')
  const registar = db.prepare(`INSERT INTO triagem_pistas(id,ronda,motivo) VALUES (?,?,?)
    ON CONFLICT(id) DO UPDATE SET ronda=excluded.ronda, motivo=excluded.motivo`)
  const publicos = new Set(
    abertas.some((p) => p.artigo)
      ? db
          .prepare(
            "SELECT DISTINCT value FROM fichas, json_each(visivel, '$.fontes') WHERE publicada IS NOT NULL",
          )
          .all()
          .map((row) => chaveArtigo(row.value))
          .filter(Boolean)
      : [],
  )
  for (const p of abertas) {
    const id = String(p.id)
    const ref = plano.semNovidade.get(id)
    if (plano.analisadas.has(id)) analisadas.add(id)
    const motivo =
      associadas.has(id) || (id.startsWith('hn-') && publicos.has(String(p.artigo)))
        ? 'associadas'
        : ref && versoes.get(ref.ficha) === ref.versao
          ? 'semNovidade'
          : plano.semEvidencia?.has(id) && plano.analisadas.has(id)
            ? 'semEvidencia'
            : plano.irrelevantes.has(id)
              ? 'irrelevantes'
              : p.canal === 'grok' && expiradas?.has(id)
                ? 'prazoGrok'
                : undefined
    if (!motivo) {
      resumo.pendentes++
      // Só contar as pistas que continuam abertas no fim da transação. As
      // chaves e o conteúdo da fila privada nunca passam para o relatório.
      if (plano.motivos) {
        const motivos = (resumo.motivos ??= {
          revisao_editorial: 0,
          aguarda_confirmacao: 0,
          fonte_indisponivel: 0,
          adiada: 0,
        })
        const causa = plano.motivos.get(id)
        if (causa && Object.hasOwn(motivos, causa)) motivos[causa]++
        else motivos.revisao_editorial++
      }
      continue
    }
    if (encerrar.run(id).changes) {
      registar.run(id, ronda, motivo)
      analisadas.add(id)
      resumo.arquivadas++
      resumo[motivo] = (resumo[motivo] ?? 0) + 1
    }
  }
  compactarPistas(db)
  resumo.analisadas = analisadas.size
  return resumo
}

export function guardarPistas(
  db: Base,
  resultados: Resultado[],
  aoGuardar?: (r: Resultado, p: Pista) => void,
  plano?: PlanoPistas,
  modo: 'normal' | 'apenas-inserir' = 'normal',
) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS pistas (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, data TEXT NOT NULL, fonte TEXT NOT NULL, arquivada INTEGER NOT NULL DEFAULT 0) STRICT, WITHOUT ROWID',
  )
  db.exec('CREATE INDEX IF NOT EXISTS pistas_abertas ON pistas(data DESC,id DESC) WHERE arquivada=0')
  db.exec(`CREATE TABLE IF NOT EXISTS triagem_pistas (
    id TEXT PRIMARY KEY REFERENCES pistas(id), canal TEXT, artigo TEXT, ronda TEXT, motivo TEXT
  ) STRICT, WITHOUT ROWID`)
  const contexto = db.prepare(`INSERT INTO triagem_pistas(id,canal,artigo) VALUES (?,?,?)
    ON CONFLICT(id) DO UPDATE SET artigo=excluded.artigo
    WHERE triagem_pistas.artigo IS NULL AND excluded.artigo IS NOT NULL`)
  const associadas =
    plano && !resultados.some((r) => r.pistas?.length) ? new Set<string>() : identificadas(db)
  const ignorar = plano ? new Set<string>() : associadas
  for (const r of resultados) for (const id of r.estrangeiras ?? []) ignorar.add(id)
  // Um conector externo pode sinalizar referências, nunca arquivar a fila existente.
  if (ignorar.size && modo === 'normal')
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
      if (ignorar.has(p.id) && !(modo === 'apenas-inserir' && r.id === 'grok')) continue
      if (p.id.startsWith('pt-')) {
        if (
          !r.id ||
          !URL.canParse(p.fonte) ||
          new URL(p.fonte).protocol !== 'https:' ||
          p.id !== idPublica(p.fonte)
        )
          continue
      } else if (referencia(p.fonte)?.id !== p.id) continue
      const nova = inserir.run(p.id, p.titulo, p.data, p.fonte).changes
      if ((nova && r.id) || p.artigo) contexto.run(p.id, r.id ?? null, p.artigo ?? null)
      if (nova) {
        if (
          associadas.has(p.id) ||
          plano?.irrelevantes.has(p.id) ||
          plano?.semNovidade.has(p.id) ||
          plano?.semEvidencia?.has(p.id)
        )
          continue
        novas++
        aoGuardar?.(r, p)
      }
    }
  }
  return novas
}

// Os rascunhos podem associar referências entre rondas. Excluir as associações
// da versão pública e de trabalho antes de contar ou escolher uma página.
const abertas = 'arquivada=0 AND id NOT IN (SELECT value FROM json_each(?))'
const ordenadas = 'SELECT id,titulo,data,fonte FROM pistas WHERE ' + abertas + ' ORDER BY data DESC, id DESC'

function excluir(db: Base, semFicha = false) {
  if (!existe(db) || !db.prepare('SELECT 1 FROM pistas WHERE arquivada=0 LIMIT 1').get()) return
  const ids = identificadas(db)
  if (
    semFicha &&
    db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='associacoes_pistas'").get()
  ) {
    const ligadas = db.prepare(
      "SELECT a.pista FROM associacoes_pistas a JOIN fichas f ON f.id=a.ficha JOIN pistas p ON p.id=a.pista WHERE p.arquivada=0 AND f.estado NOT IN ('Retirada','Rejeitada')",
    )
    for (const r of ligadas.all()) ids.add(String(r.pista))
  }
  return JSON.stringify([...ids])
}
const abertasGrok = 'pistas JOIN grok_contexto_v2 USING(id) WHERE ' + abertas
function contar(db: Base, ids: string | undefined, soGrok = false) {
  if (
    !ids ||
    (soGrok &&
      !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='grok_contexto_v2'").get())
  )
    return 0
  return Number(
    db.prepare('SELECT count(*) AS n FROM ' + (soGrok ? abertasGrok : 'pistas WHERE ' + abertas)).get(ids)!.n,
  )
}
function lerPista(r: Record<string, unknown>): Pista {
  return { id: String(r.id), titulo: String(r.titulo), data: String(r.data), fonte: String(r.fonte) }
}
export function contarPistas(db: Base, soGrok = false) {
  return contar(db, excluir(db), soGrok)
}
export function obterPista(db: Base, id: string) {
  if (!existe(db)) return
  const r = db.prepare('SELECT id,titulo,data,fonte FROM pistas WHERE arquivada=0 AND id=?').get(id)
  if (r && !identificadas(db).has(id)) return lerPista(r)
}
export function paginaPistas(db: Base, numero: string | null, soGrok = false, semFicha = false) {
  const ids = excluir(db, semFicha)
  const pagina = paginacao(contar(db, ids, soGrok), numero, 25)
  const consulta = soGrok
    ? 'SELECT id,titulo,data,fonte FROM ' +
      abertasGrok +
      " ORDER BY json_extract(dados,'$.instante') DESC,id DESC"
    : ordenadas
  const pistas =
    ids && pagina.total
      ? db
          .prepare(consulta + ' LIMIT ? OFFSET ?')
          .all(ids, pagina.fim - pagina.inicio, pagina.inicio)
          .map(lerPista)
      : []
  return { pistas, pagina }
}
export function pistasPendentes(db: Base): Pista[] {
  const ids = excluir(db)
  return ids ? db.prepare(ordenadas).all(ids).map(lerPista) : []
}
export function arquivarPista(db: Base, id: string) {
  return (
    existe(db) && !!db.prepare('UPDATE pistas SET arquivada=1 WHERE id=? AND arquivada=0').run(id).changes
  )
}
