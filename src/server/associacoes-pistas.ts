import { contem, entidadeThreat, limpar, mesmoPeriodo, nomesEntidade } from './nomes-pistas.ts'
import type { Base } from './db.ts'
import { referenciaEditorial } from './referencias-pistas.ts'
import type { Pista } from './pistas.ts'
import { paginacao } from '../data/paginacao.ts'

export const razoes = {
  fonte: 'A ficha já cita esta referência',
  contexto: 'Entidade e contexto compatíveis com a data do incidente ou da divulgação',
}
type Motivo = keyof typeof razoes
type Sinal = Pista & { entidade?: string; resumo?: string; outras?: string[]; incidente?: string }
type Alvo = {
  id: string
  entidade: string
  titulo: string
  data: string
  incidente?: string
  factos?: string
  dados?: string[]
  fontes: string[]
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
    /\b(?:exposicao|extracao|extraiu|extrairam|extraid[oa]s?|exfiltracao|fuga|expost[oa]s?|roubo|divulgacao|leak)\b/,
    /\b(?:acesso (?:nao autorizado|indevido|a (?:dados|nomes|certidoes|ficheiros|registos))|acede|acedeu|acedidos|intrusao)\b/,
    /\b(?:nif|contribuinte)\b/,
    /\b(?:credenciais|palavras passe|passwords)\b/,
    /\b(?:d[d]?os|indisponibilidade|interrupcao)\b/,
    /\b(?:contabilidade|contabilistic[ao]s?)\b/,
    /\b(?:moradas|enderecos postais)\b/,
    /\b(?:dados pessoais|personal data|nomes? e moradas?|nome completo|contactos pessoais)\b/,
  ].map((r) => r.test(s))
}

// Uma janela curta descrita nos factos pode datar uma pista do RSS. Nunca
// substituir uma data estruturada nem inferir um ataque da data de um aviso.
function intervaloIncidente(f: Alvo) {
  const datas = new Set<string>()
  if (f.incidente || !f.factos || !Number.isFinite(Date.parse(f.data))) return datas
  const frases = f.factos.split(/[.!?\n]/).map(limpar)
  const intervalo =
    /\b(?:atividade maliciosa|intrusao|acesso indevido|ciberataque|ataque|incidente) (?:ocorreu )?entre (?:os dias )?(\d{1,2}) e (\d{1,2}) de ([a-z]+)(?: de (\d{4}))?\b/g
  const candidatos = frases.flatMap((frase) => [...frase.matchAll(intervalo)])
  if (candidatos.length !== 1) return datas
  const [expressao, inicio, fim, nome, ano] = candidatos[0]
  const frase = candidatos[0].input!
  if (
    /\b(?:nao|sem|negou|negada|descartou|desmentiu|alegado|alegada|possivel|simulacao|exercicio)\b/.test(
      frase,
    )
  )
    return datas
  if (
    !expressao.includes(' ocorreu ') &&
    !/\b(?:identificou|detetou|confirmou|registou|sofreu|houve) (?:um |uma )?$/.test(
      frase.slice(0, candidatos[0].index),
    )
  )
    return datas
  const meses =
    'janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ')
  const mes = meses.indexOf(nome) + 1
  if (!mes || +inicio < 1 || +fim <= +inicio || +fim - +inicio > 2) return datas
  for (let dia = +inicio; dia <= +fim; dia++) {
    const iso = [ano ?? f.data.slice(0, 4), String(mes).padStart(2, '0'), String(dia).padStart(2, '0')].join(
      '-',
    )
    const idade = Date.parse(f.data) - Date.parse(iso)
    if (!(idade >= 0 && idade <= 30 * 86400000) || new Date(iso).toISOString().slice(0, 10) !== iso)
      return new Set<string>()
    datas.add(iso)
  }
  return datas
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
    // Apenas a descrição factual da ficha. Conselhos genéricos e o resto da página não entram.
    const nomes = nomesEntidade(f.entidade)
    const detalhes = pormenores(limpar([f.titulo, f.factos, ...(f.dados ?? [])].join(' ')))
    return { ...f, nomes, detalhes, intervalo: intervaloIncidente(f) }
  })
  return (s: Sinal): { ficha: string; motivo: Motivo } | undefined => {
    const certas = new Set<string>()
    for (const url of [s.fonte, ...(s.outras ?? [])]) {
      const k = referenciaEditorial(url)
      if (k) for (const id of porFonte.get(k) ?? []) certas.add(id)
    }
    if (certas.size > 1) return
    if (certas.size === 1) return { ficha: [...certas][0], motivo: 'fonte' }
    const declarados = nomesEntidade(s.entidade ?? '')
    const texto = limpar(s.titulo + ' ' + (s.resumo ?? ''))
    const detalhes = pormenores(texto)
    const possiveis = fichas.filter((f) => {
      if (f.intervalo.size && s.incidente && !f.intervalo.has(s.incidente)) return false
      if (!mesmoPeriodo(f, s) && !f.intervalo.has(s.incidente ?? s.data)) return false
      if (s.entidade?.trim()) return f.nomes.some((nome) => declarados.includes(nome))
      return f.nomes.some((nome) => contem(texto, nome))
    })
    if (possiveis.length !== 1) return
    const f = possiveis[0]
    const comuns = detalhes.filter((v, i) => v && f.detalhes[i]).length
    // O RSS nacional frequentemente só indica o nome. Esta associação privada
    // exige uma data exata, uma marca inequívoca e uma única ficha possível.
    const nomeRSS = s.fonte.startsWith('https://threat.pt/pt/ciberataques/') && entidadeThreat(s.titulo)
    if (
      nomeRSS &&
      !s.entidade &&
      (s.data === f.incidente || s.data === f.data || f.intervalo.has(s.data)) &&
      nomesEntidade(nomeRSS).some((n) => n.length >= 6 && f.nomes.includes(n))
    )
      return { ficha: f.id, motivo: 'contexto' }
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
  const investigacao = existe(db, 'analise_pistas')
  const abertas = db
    .prepare(
      `SELECT p.id,p.fonte,p.titulo,p.data,${contexto ? 'c.dados' : 'NULL'} AS contexto,
    ${investigacao ? "i.dados->>'$.ficha'" : 'NULL'} AS investigacao
    FROM pistas p LEFT JOIN triagem_pistas t USING(id)
    ${investigacao ? 'LEFT JOIN analise_pistas i USING(id)' : ''}
    ${contexto ? 'LEFT JOIN grok_contexto_v2 c USING(id)' : ''}
    WHERE p.arquivada=0 AND t.motivo IS NULL ${apenasGrok ? "AND t.canal='grok'" : ''}`,
    )
    .all()
  if (!abertas.length) return 0
  const alvos = db
    .prepare(
      `SELECT id,trabalho->>'$.entidade' AS entidade,trabalho->>'$.titulo' AS titulo,
    trabalho->>'$.data' AS data,trabalho->>'$.incidente' AS incidente,trabalho->'$.fontes' AS fontes,
    trabalho->>'$.factos' AS factos,trabalho->'$.dados' AS dados
    FROM fichas WHERE estado NOT IN ('Retirada','Rejeitada')`,
    )
    .all()
    .map((row) => ({
      id: String(row.id),
      entidade: String(row.entidade ?? ''),
      titulo: String(row.titulo ?? ''),
      data: String(row.data ?? ''),
      factos: String(row.factos ?? ''),
      dados: JSON.parse(String(row.dados ?? '[]')) as string[],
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
    const direta = resolver({
      id: String(p.id),
      titulo: String(p.titulo),
      data: String(p.data),
      fonte: String(p.fonte),
      entidade: c?.organisation,
      resumo: [c?.summary, c?.incident_type, ...(c?.affected_data ?? [])].join(' '),
      incidente: c?.incident_date,
      outras: c?.sources?.map((s: { url: string }) => s.url),
    })
    const grupo = p.investigacao && alvos.find((a) => a.id === p.investigacao)
    const v = direta ?? (grupo ? { ficha: grupo.id, motivo: 'contexto' as const } : undefined)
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
