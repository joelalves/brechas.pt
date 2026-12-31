import { z } from 'astro/zod'
import catalogo from '../../docs/brechas-pt-fontes.json' with { type: 'json' }
import { fonteHoraria } from '../data/pesquisa.ts'
import { endereco, urlIndice } from './observacao.ts'
import { idPublica, type Pista } from './pistas.ts'

const publicacoes = catalogo.fontes.filter((f) => fonteHoraria(f) && ['Oficial', 'Imprensa'].includes(f.tipo))
const origens = new Set(publicacoes.map((f) => new URL(f.url).origin))
const semBarra = (s: string) => s.replace(/\/$/, '')
const indices = new Set(publicacoes.flatMap((f) => [semBarra(f.url), semBarra(urlIndice(f))]))
const estadoX =
  /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(?:[A-Za-z0-9_]{1,15}|i\/web)\/status\/([1-9]\d{0,19})$/
const contacto = /(?:\p{Nd}[\p{Z}\p{P}+]*){9}/u

// Apenas referências públicas diretas. Não consultar o destino nem conservar o nome de utilizador.
function canonica(url: string) {
  const estado = estadoX.exec(url)
  if (estado) return 'https://x.com/i/status/' + estado[1]
  if (!/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*(?:\.html?)?\/?$/.test(url)) return
  if (!URL.canParse(url)) return
  const { origin, pathname } = new URL(url)
  // Algumas redações usam /ano/mês/dia/ seguido do número da notícia.
  const caminho = pathname.replace(/^\/20\d\d\/\d{1,2}\/\d{1,2}\//, '')
  if (!origens.has(origin) || indices.has(semBarra(url)) || contacto.test(caminho)) return
  if (/\/(?:redirect|out|go|track|pixel|share|account|reset|auth|oauth|wp-json)(?:[-/]|$)/i.test(url)) return
  return endereco(url, origin)
}

const texto = (limite: number, minimo = 1) =>
  z
    .string()
    .min(minimo)
    .max(limite)
    .refine((s) => {
      const t = s.normalize('NFKC')
      return t.trim().length >= minimo && !/[<>@\p{C}\p{Zl}\p{Zp}]|:\/\/|www\./iu.test(t) && !contacto.test(t)
    })
const campo = texto(160).nullish()
const lista = z.array(texto(240)).max(20).nullish()
const data = z.iso.date()
const periodo = z.union([data, z.iso.datetime({ offset: true })]).nullish()
const fonte = z.strictObject({
  name: campo,
  url: z
    .string()
    .max(500)
    .regex(/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_/.\-]+$/)
    .transform((s, ctx) => {
      const url = canonica(s)
      if (url) return url
      ctx.addIssue({ code: 'custom', message: 'Referência pública inválida.' })
      return z.NEVER
    })
    .describe(
      'URL HTTPS direto de publicação do X/Twitter ou artigo da imprensa ou autoridade ativa no catálogo. Sem parâmetros ou fragmento.',
    ),
  publication_date: data.nullish(),
  type: campo,
})
const pista = z.strictObject({
  organisation: campo,
  official_domain: campo,
  country: z.literal('PT'),
  portugal_connection: campo,
  title: texto(150, 2).describe('Título curto sem dados pessoais ou ligações.'),
  summary: texto(400).nullish(),
  incident_type: campo,
  discovery_type: z
    .enum([
      'NEW_INCIDENT',
      'NEW_LEAD',
      'INCIDENT_UPDATE',
      'OFFICIAL_CONFIRMATION',
      'OFFICIAL_DENIAL',
      'REGULATORY_UPDATE',
      'CORRECTION',
    ])
    .nullish(),
  evidence_classification: z
    .enum([
      'OFFICIAL_STATEMENT',
      'JOURNALISTIC_REPORT',
      'UNVERIFIED_ALLEGATION',
      'UNDER_INVESTIGATION',
      'OFFICIAL_DENIAL',
      'CORRECTION',
      'REGULATORY_DECISION',
    ])
    .nullish(),
  incident_date: data.nullish(),
  publication_date: data.describe(
    `Data de publicação nos últimos ${catalogo.dias_recentes} dias, sem datas futuras.`,
  ),
  affected_people: z.int().nonnegative().nullish(),
  affected_data: lista,
  threat_actor: campo,
  data_exposure_confirmed: z.boolean().nullish(),
  official_confirmation: z.boolean().nullish(),
  regulatory_fine: z
    .strictObject({
      amount: z.number().nonnegative().nullish(),
      currency: campo,
      authority: campo,
      decision_date: data.nullish(),
      status: campo,
    })
    .nullish(),
  new_information: lista,
  sources: z.array(fonte).min(1).max(5).describe('A primeira fonte identifica a pista. Todas são validadas.'),
  requires_editorial_validation: z.literal(true),
})
const lote = z.strictObject({
  source: z.literal('grok'),
  execution_id: z
    .string()
    .regex(/^[A-Za-z0-9_.:-]{1,100}$/)
    .nullish(),
  search_from: periodo,
  search_until: periodo,
  status: z
    .enum(['success', 'no_results', 'partial', 'error'])
    .describe('success exige pistas, no_results e error exigem lista vazia. partial aceita ambos.'),
  total_leads: z.int().min(0).max(5).describe('Número de elementos de leads antes de eliminar duplicados.'),
  leads: z.array(pista).max(5),
  coverage: z
    .strictObject({
      sources_consulted: lista,
      sources_unavailable: lista,
      limitations: lista,
    })
    .nullish(),
  dry_run: z.boolean().default(true),
})

export const esquemaGrok = z.toJSONSchema(lote, { io: 'input' })

function invalido(): never {
  throw Error('Lote de pistas inválido.')
}

export const prefixoGrok = 'Grok · Por verificar · '

export type SinalGrok = z.output<typeof pista>
export function interpretarGrok(args: unknown, agora = Date.now()) {
  const entrada = lote.safeParse(args)
  if (!entrada.success) invalido()
  const { dry_run, leads, status, total_leads, search_from, search_until } = entrada.data
  if (
    total_leads !== leads.length ||
    (status === 'success' && !total_leads) ||
    ((status === 'no_results' || status === 'error') && total_leads)
  )
    invalido()

  const dia = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: catalogo.fuso })
  const hoje = dia(agora)
  const desde = new Date(Date.parse(hoje) - catalogo.dias_recentes * 86400000).toISOString().slice(0, 10)
  for (const limite of [search_from, search_until])
    if (limite && (limite.length === 10 ? limite > hoje : Date.parse(limite) > agora)) invalido()
  if (search_from && search_until) {
    const dataLocal = (s: string) => (s.length === 10 ? s : dia(Date.parse(s)))
    if (search_from.length === 10 || search_until.length === 10) {
      if (dataLocal(search_from) > dataLocal(search_until)) invalido()
    } else if (Date.parse(search_from) > Date.parse(search_until)) invalido()
  }

  const unicas = new Map<string, Pista>()
  for (const p of leads) {
    const datas = [
      p.incident_date,
      p.regulatory_fine?.decision_date,
      ...p.sources.map((s) => s.publication_date),
    ]
    if (p.publication_date < desde || p.publication_date > hoje || datas.some((d) => d && d > hoje))
      invalido()
    const fonte = p.sources[0].url
    const id = idPublica(fonte)
    p.title = p.title.trim().replace(/\s+/gu, ' ')
    const titulo = prefixoGrok + p.title
    if (!unicas.has(id)) unicas.set(id, { id, titulo, data: p.publication_date, fonte })
  }
  return { simular: dry_run, pistas: [...unicas.values()], total: total_leads, dados: entrada.data }
}

export function validarGrok(args: unknown, agora = Date.now()) {
  const { simular, pistas, total } = interpretarGrok(args, agora)
  return { simular, pistas, total }
}
