import { enlaceWeb } from './enlace-web.ts'
import { normalizar, palabras, contiene } from './busqueda.ts'

export const riesgos = ['Muito alto', 'Alto', 'Médio', 'Baixo', 'Por avaliar'] as const
export const certezas = ['Exposição confirmada', 'Alcance em análise', 'Exposição por confirmar'] as const
export const estados = [
  'Rascunho',
  'Em revisão',
  'Aprovada',
  'Por validar',
  'Publicada',
  'Rejeitada',
  'Retirada',
] as const
export type Estado = (typeof estados)[number]
export type Riesgo = (typeof riesgos)[number]
export interface Ficha {
  titulo: string
  entidade: string
  setor: string
  data: string
  risco: string
  certeza: string
  dados: string[]
  factos: string
  impacto: string
  empresa: string
  utilizador: string
  agora: string
  fontes: string[]
  canal: string
}
export interface Publicacao extends Ficha {
  automatica?: boolean
  id: string
  publicada: string
}
export class ErroEditorial extends Error {}

const formato = (month: 'short' | 'long') =>
  new Intl.DateTimeFormat('pt-PT', { timeZone: 'UTC', day: 'numeric', month, year: 'numeric' })
const longo = formato('long'),
  curto = formato('short')
export const fecha = (iso: string, curta = false) =>
  (curta ? curto : longo).format(new Date(iso)).replaceAll(' de ', curta ? ' ' : ' de ')
export const instante = (iso: string) =>
  new Date(iso).toLocaleString('pt-PT', {
    timeZone: 'Europe/Lisbon',
    dateStyle: 'short',
    timeStyle: 'short',
  })
export const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' })
export const dominio = (url: string) => new URL(url).hostname.replace(/^www\./, '')
export const unica = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'pt-PT'))
export function identificador(nome: string) {
  return (
    normalizar(nome)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 55) || 'entidade'
  )
}
export function lerFicha(form: URLSearchParams): Ficha {
  const campo = (nome: string) => (form.get(nome) ?? '').trim().replace(/\r\n?/g, '\n')
  const lista = (nome: string, sep: RegExp) => [
    ...new Set(
      campo(nome)
        .split(sep)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ]
  return {
    titulo: campo('titulo'),
    entidade: campo('entidade'),
    setor: campo('setor'),
    data: campo('data'),
    risco: campo('risco'),
    certeza: campo('certeza'),
    dados: lista('dados', /[,\n]/),
    factos: campo('factos'),
    impacto: campo('impacto'),
    empresa: campo('empresa'),
    utilizador: campo('utilizador'),
    agora: campo('agora'),
    fontes: lista('fontes', /\n/),
    canal: campo('canal'),
  }
}
function ligacao(url: string) {
  try {
    enlaceWeb(url)
    const u = new URL(url)
    if (
      !/^https:\/\//i.test(url) ||
      /[\s\\]/.test(url) ||
      url.length > 1500 ||
      !u.hostname.includes('.') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) ||
      /\.(localhost|local|internal)$/.test(u.hostname) ||
      u.port
    )
      throw new Error()
  } catch {
    throw new ErroEditorial(
      'Usa uma ligação HTTPS pública sem espaços, portas ou credenciais. Coloca cada fonte numa linha.',
    )
  }
}
export function validar(f: Ficha, completa = true) {
  const erro = (msg: string) => {
    throw new ErroEditorial(msg)
  }
  if (!f.entidade || !f.titulo) erro('Indica a entidade e o título, mesmo num rascunho.')
  if (
    f.entidade.length > 100 ||
    f.titulo.length > 180 ||
    f.setor.length > 70 ||
    [f.factos, f.impacto, f.empresa, f.utilizador, f.agora].some((x) => x.length > 4000) ||
    f.dados.length > 20 ||
    f.dados.some((x) => x.length > 70) ||
    f.fontes.length > 8
  )
    erro('Revê o comprimento dos campos. Cada ficha aceita até 20 tipos de dados e 8 fontes.')
  if (
    f.data &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(f.data) ||
      !Number.isFinite(Date.parse(f.data)) ||
      new Date(f.data).toISOString().slice(0, 10) !== f.data ||
      f.data > hoje())
  )
    erro('Indica uma data de divulgação válida, até hoje.')
  if (f.risco && !riesgos.some((r) => r === f.risco)) erro('Seleciona um risco válido.')
  if (f.certeza && !certezas.some((c) => c === f.certeza)) erro('Indica o grau de confirmação.')
  f.fontes.forEach(ligacao)
  if (f.canal) ligacao(f.canal)
  if (!completa) return
  if (!f.data || !f.setor || !f.risco || !f.certeza || !f.dados.length)
    erro('Falta a data, o setor, o risco, o grau de confirmação ou a lista de dados.')
  if (!f.factos || !f.impacto) erro('Descreve os factos e o impacto conhecido.')
  if (!f.empresa || !f.utilizador || !f.agora)
    erro('Inclui medidas para a organização, prevenção para os utilizadores e ações imediatas.')
  if (!f.fontes.length) erro('É obrigatória pelo menos uma fonte pública.')
}

export function filtrar(fichas: Publicacao[], p: URLSearchParams) {
  const termos = palabras((p.get('q') ?? '').slice(0, 100)).slice(0, 12)
  const coincide = contiene(termos)
  const obter = (chave: string) => p.get(chave) || ''
  const lista = fichas.filter(
    (f) =>
      (!obter('ano') || f.data.slice(0, 4) === obter('ano')) &&
      (!obter('risco') || f.risco === obter('risco')) &&
      (!obter('setor') || f.setor === obter('setor')) &&
      (!obter('dados') || f.dados.includes(obter('dados'))) &&
      coincide(normalizar([f.entidade, f.titulo, f.setor, ...f.dados].join(' '))),
  )
  if (obter('ordem') === 'antigas') return lista.reverse()
  if (obter('ordem') === 'risco') {
    const peso = (r: string) => riesgos.findIndex((x) => x === r)
    return lista.sort((a, b) => peso(a.risco) - peso(b.risco))
  }
  return lista
}
