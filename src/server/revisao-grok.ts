import type { CoberturaPista } from './cobertura-pistas.ts'
import { mesmoPeriodo } from './nomes-pistas.ts'
import { normalizar } from '../data/busqueda.ts'
import { hash } from './grok-oauth.ts'
import {
  limiteGrok,
  pareceresPreservadosGrok,
  preservarParecerGrok,
  recebidaGrok,
  semProvaGrok,
} from './prazo-grok.ts'
import { contextoGrok } from './fila-grok.ts'
import type { Base } from './db.ts'
import { prefixoGrok, validarGrok } from './grok-pistas.ts'
import type { MotivoPendente, PistaPendente } from './pistas.ts'
import { suficiente, type Artigo, type Prova } from './provas.ts'

export const estadosGrok = {
  oficial: 'Foi encontrada evidência oficial. Confirmar a correspondência com a pista.',
  cruzada: 'Foram encontradas fontes de imprensa independentes. Rever antes de validar.',
  parcial: 'Há referências relacionadas, mas falta confirmação independente.',
  negativa: 'A fonte indica ausência de evidências. Rever o comunicado.',
  conflito: 'Há indícios contraditórios. É necessária revisão editorial.',
  pendente: 'Sem confirmação nas fontes consultadas.',
  indisponivel: 'Não foi possível ler a referência. Tentar de novo.',
  adiada: 'Consulta adiada. A pista continua na fila.',
} as const
export type RevisaoGrok = {
  id: string
  estado: keyof typeof estadosGrok
  fontes: string[]
  quando: string
  versaoSinal?: string
  cobertura?: CoberturaPista
}

function versaoSinal(contexto: ReturnType<typeof contextoGrok> | undefined, id: string) {
  const envio = contexto?.get(id)
  return envio ? hash(JSON.stringify(envio)) : undefined
}

const termos = (s: string) =>
  normalizar(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const generico =
  /^(portugal|portugues[ae]s?|empresa|grupo|organizacao|entidade|clientes?|dados|pessoais|ataque|ciberataque|seguranca|violacao|fuga|informacao|acesso|incidente|exposicao|possivel|contra|alegad[ao]|confirm\w*|ransomware|breach|leak|para|das|dos|por|com|nosso|uma|que|tem|sem|aos|nov[ao]|sobre|indevido|utilizadores|vitima|alerta|apos|sofre\w*)$/
function chaves(texto: string) {
  return termos(texto)
    .split(' ')
    .filter((t) => t.length >= 3 && /[a-z]/.test(t) && !generico.test(t))
}

// A fila indica o que pesquisar. Só o conteúdo de uma publicação admitida
// pelo leitor do catálogo pode dar origem a uma prova.
export function pesquisaGrok(
  pendentes: PistaPendente[],
  agora: number,
  contexto?: ReturnType<typeof contextoGrok>,
) {
  const sinais = new Map<
    string,
    { id: string; titulo: string; data: string; incidente?: string; entidade?: string }
  >()
  const palavras = new Set<string>()
  const adicionais = new Map<string, string[]>()
  const referencias = new Set<string>()
  for (const p of pendentes) {
    if (p.canal !== 'grok' || !p.titulo.startsWith(prefixoGrok)) continue
    const titulo = p.titulo.slice(prefixoGrok.length)
    const dados = contexto?.get(p.id)?.dados
    const pesquisa = [dados?.organisation, titulo].filter(Boolean).join(' ')
    try {
      const [v] = validarGrok(
        {
          source: 'grok',
          status: 'success',
          total_leads: 1,
          leads: [
            {
              ...dados,
              country: 'PT',
              title: titulo,
              publication_date: p.data,
              sources: dados?.sources ?? [{ url: p.fonte }],
              requires_editorial_validation: true,
            },
          ],
        },
        contexto?.get(p.id)?.instante ?? agora,
      ).pistas
      if (v.id !== p.id || v.fonte !== p.fonte || v.titulo !== p.titulo) continue
    } catch {
      continue
    }
    const outras = dados?.sources.slice(1).map((s) => s.url) ?? []
    adicionais.set(p.fonte, outras)
    for (const url of outras) referencias.add(url)
    sinais.set(p.fonte, {
      id: p.id,
      entidade: dados?.organisation ?? undefined,
      incidente: dados?.incident_date ?? undefined,
      titulo: ' ' + termos(pesquisa) + ' ',
      data: p.data,
    })
    for (const t of chaves(pesquisa)) palavras.add(t)
  }
  if (!sinais.size) return
  const negativas = new Map<string, Set<string>>()
  const reservadas = new Set<string>(referencias)
  const lidas = new Set<string>()
  return {
    sinais,
    adicionais,
    referencias,
    reservadas,
    relevante(titulo: string) {
      return chaves(titulo).some((t) => palavras.has(t))
    },
    artigo(a: Artigo, negativa: boolean) {
      if (sinais.has(a.url)) lidas.add(a.url)
      if (!negativa || !['Oficial', 'Imprensa'].includes(a.tipo)) return
      for (const [url, s] of sinais) {
        if (
          url !== a.url &&
          !(
            a.data &&
            mesmoPeriodo(s, a) &&
            chaves(a.titulo).some(
              (t) =>
                s.titulo.includes(' ' + t + ' ') && (' ' + termos(a.corpo) + ' ').includes(' ' + t + ' '),
            )
          )
        )
          continue
        const neg = negativas.get(url) ?? new Set<string>()
        neg.add(a.url)
        negativas.set(url, neg)
      }
    },
    concluir(provas: Prova[], motivos: Map<string, MotivoPendente>, semFontes: boolean) {
      const revisoes: RevisaoGrok[] = []
      for (const [url, s] of sinais) {
        const causa = motivos.get(s.id)
        const candidatas = provas.filter((p) => {
          if (!mesmoPeriodo(s, p)) return false
          const nome = termos(p.entidade).replace(/ portugal$/, '')
          return (
            (p.url === url || (chaves(nome).length && s.titulo.includes(' ' + nome + ' '))) &&
            (p.exposicao || !!p.sancao || p.medidas.length > 0 || !!p.detecao)
          )
        })
        const grupos = Map.groupBy(candidatas, (p) =>
          JSON.stringify([termos(p.entidade), p.id, p.sancao?.processo, p.exposicao]),
        )
        // Uma coincidência de nome nunca valida o incidente. Assinalar
        // apenas a existência de provas para o editor verificar.
        const grupo = grupos.size === 1 ? candidatas : []
        const fontes = new Set<string>()
        if (lidas.has(url)) fontes.add(url)
        for (const ref of negativas.get(url) ?? []) fontes.add(ref)
        for (const p of candidatas) fontes.add(p.url)
        for (const ref of fontes) reservadas.add(ref)
        let estado: RevisaoGrok['estado'] = 'pendente'
        if (negativas.has(url)) estado = candidatas.length ? 'conflito' : 'negativa'
        else if (grupo.some((p) => p.oficial)) estado = 'oficial'
        else if (suficiente(grupo)) estado = 'cruzada'
        else if (candidatas.length) estado = 'parcial'
        else if (causa === 'adiada') estado = 'adiada'
        else if (semFontes || causa === 'fonte_indisponivel') estado = 'indisponivel'
        revisoes.push({
          id: s.id,
          versaoSinal: versaoSinal(contexto, s.id),
          estado,
          fontes: [...fontes].slice(0, 6),
          quando: new Date(agora).toISOString(),
        })
      }
      return revisoes
    },
  }
}

export function guardarRevisoesGrok(db: Base, revisoes?: RevisaoGrok[]) {
  const expiradas = new Set<string>()
  if (!revisoes?.length) return expiradas
  const ids = revisoes.map((r) => r.id)
  preservarParecerGrok(db, ids)
  db.exec(`CREATE TABLE IF NOT EXISTS verificacoes_grok (
    id TEXT PRIMARY KEY REFERENCES pistas(id) ON DELETE CASCADE,
    quando TEXT NOT NULL, estado TEXT NOT NULL, fontes TEXT NOT NULL CHECK(json_valid(fontes))
  ) STRICT, WITHOUT ROWID`)
  if (
    !db
      .prepare('PRAGMA table_info(verificacoes_grok)')
      .all()
      .some((c) => c.name === 'cobertura')
  )
    db.exec(
      'ALTER TABLE verificacoes_grok ADD COLUMN cobertura TEXT CHECK(cobertura IS NULL OR json_valid(cobertura))',
    )
  const guardar = db.prepare(`INSERT INTO verificacoes_grok(id,quando,estado,fontes,cobertura)
    SELECT id,?,?,?,? FROM pistas JOIN triagem_pistas USING(id)
    WHERE id=? AND arquivada=0 AND canal='grok' AND motivo IS NULL
    ON CONFLICT(id) DO UPDATE SET quando=excluded.quando,estado=excluded.estado,fontes=excluded.fontes,cobertura=excluded.cobertura
    WHERE verificacoes_grok.quando <= excluded.quando`)
  // Outra janela pode ter importado uma retificação enquanto o agente lia
  // as fontes. Uma revisão anterior nunca deve validar o novo conteúdo.
  const atuais = contextoGrok(db, ids)
  const protegidas = pareceresPreservadosGrok(db, ids)
  for (const r of revisoes) {
    const c = atuais.get(r.id)
    if (r.versaoSinal !== versaoSinal(atuais, r.id)) continue
    if (
      !guardar.run(
        r.quando,
        r.estado,
        JSON.stringify(r.fontes),
        r.cobertura ? JSON.stringify(r.cobertura) : null,
        r.id,
      ).changes
    )
      continue
    // Só um parecer desta ronda, sobre a versão que ainda está na fila,
    // é elegível. Uma verificação privada guarda o parecer e ignora o conjunto.
    if (
      c &&
      Number.isSafeInteger(recebidaGrok(c)) &&
      recebidaGrok(c) > 0 &&
      Date.parse(r.quando) >= limiteGrok(c) &&
      semProvaGrok(r.estado) &&
      !protegidas.has(r.id)
    )
      expiradas.add(r.id)
  }
  return expiradas
}

export function lerRevisoesGrok(db: Base, ids: string[]) {
  const revisoes = new Map<string, RevisaoGrok>()
  if (
    !ids.length ||
    !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='verificacoes_grok'").get()
  )
    return revisoes
  for (const r of db
    .prepare('SELECT * FROM verificacoes_grok WHERE id IN (SELECT value FROM json_each(?))')
    .all(JSON.stringify(ids))) {
    const id = String(r.id)
    const estado = String(r.estado) as RevisaoGrok['estado']
    if (Object.hasOwn(estadosGrok, estado))
      revisoes.set(id, {
        id,
        estado,
        quando: String(r.quando),
        fontes: JSON.parse(String(r.fontes)),
        ...(r.cobertura ? { cobertura: JSON.parse(String(r.cobertura)) } : {}),
      })
  }
  return revisoes
}
