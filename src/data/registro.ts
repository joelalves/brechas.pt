import {
  ambitos,
  centimos,
  correspondeCoima,
  situacoes,
  temCoima,
  valorAtual,
  type Sancao,
} from './sancoes.ts'
import { dadosParaFiltro } from './categorias.ts'
import { paragrafos } from './paragrafos.ts'
import { enlaceWeb } from './enlace-web.ts'
import { normalizar, palabras, contiene, priorizarExatas } from './busqueda.ts'

export const riesgos = ['Muito alto', 'Alto', 'Médio', 'Baixo', 'Por avaliar'] as const
export const explicacoesRisco = [
  'Possibilidade de fraude imediata ou danos graves, como a exposição de credenciais ativas ou informação clínica identificável.',
  'Combinação de identificadores, contactos ou documentos que facilita fraude dirigida.',
  'Contactos ou informação operacional que pode facilitar mensagens fraudulentas, com impacto ainda limitado ou em apuramento.',
  'Informação pouco sensível e de alcance restrito, com poucas possibilidades de abuso conhecidas.',
  'A fonte ainda não permite estimar as consequências com confiança.',
] as const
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
export const regioes = [
  'Açores',
  'Aveiro',
  'Beja',
  'Braga',
  'Bragança',
  'Castelo Branco',
  'Coimbra',
  'Évora',
  'Faro',
  'Guarda',
  'Leiria',
  'Lisboa',
  'Madeira',
  'Portalegre',
  'Porto',
  'Santarém',
  'Setúbal',
  'Viana do Castelo',
  'Vila Real',
  'Viseu',
]
const extras = [
  'tipo',
  'regiao',
  'incidente',
  'detecao',
  'fornecedor',
  'resposta',
  'certificacao',
  'fonteCertificado',
  'logotipo',
] as const
export interface Ficha extends Partial<Record<(typeof extras)[number], string>> {
  marcos?: { dia: string; texto: string; fonte: string }[]
  destaques?: string[]
  sancao?: Sancao | null
  contextoEditado?: 'sim'
  titulo: string
  entidade: string
  setor: string
  data: string
  risco: string
  emInvestigacao?: 'sim'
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
  revista?: string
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
const horaLisboa = new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'Europe/Lisbon',
  dateStyle: 'short',
  timeStyle: 'short',
})
export const instante = (iso: string) => {
  const ms = Date.parse(iso)
  return Number.isNaN(ms) ? 'Invalid Date' : horaLisboa.format(ms)
}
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
  const sancao = {
    estado: campo('coimaEstado') as Sancao['estado'],
    ambito: campo('coimaAmbito') as Sancao['ambito'],
    autoridade: campo('coimaAutoridade'),
    processo: campo('coimaProcesso'),
    data: campo('coimaData'),
    valor: campo('coimaValor'),
    fonte: campo('coimaFonte'),
    acompanhamento: campo('coimaAcompanhamento'),
    nota: campo('coimaNota'),
  }
  const destaques = lista('destaques', /\n/)
  const marcos = lista('marcos', /\n/).map((linha) => {
    const [dia, fonte = '', ...texto] = linha.split('|')
    return { dia: dia.trim(), fonte: fonte.trim(), texto: texto.join('|').trim() }
  })
  return {
    ...(destaques.length ? { destaques } : {}),
    ...(marcos.length ? { marcos } : {}),
    ...(Object.values(sancao).some(Boolean) ? { sancao } : form.has('coimaEstado') ? { sancao: null } : {}),
    titulo: campo('titulo'),
    entidade: campo('entidade'),
    setor: campo('setor'),
    data: campo('data'),
    risco: campo('risco'),
    ...(campo('emInvestigacao') === 'sim' ? { emInvestigacao: 'sim' as const } : {}),
    certeza: campo('certeza'),
    dados: lista('dados', /[,\n]/),
    factos: campo('factos'),
    impacto: campo('impacto'),
    empresa: campo('empresa'),
    utilizador: campo('utilizador'),
    agora: campo('agora'),
    fontes: lista('fontes', /\n/),
    canal: campo('canal'),
    ...(campo('contextoEditado') === 'sim' ? { contextoEditado: 'sim' as const } : {}),
    ...Object.fromEntries(extras.map((k) => [k, campo(k)]).filter(([, v]) => v)),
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
export function camposEmFalta(f: Ficha) {
  const campos = [
    [f.data, 'data de divulgação'],
    [f.setor, 'setor'],
    [f.risco, 'risco'],
    [f.certeza, 'grau de confirmação'],
    [f.dados.length, 'tipos de dados'],
    [f.factos, 'factos'],
    [f.impacto, 'impacto'],
    [f.empresa, 'prevenção para a organização'],
    [f.utilizador, 'prevenção para os utilizadores'],
    [f.agora, 'ações imediatas'],
    [f.fontes.length, 'fonte pública'],
  ] as const
  return campos.filter(([valor]) => !valor).map(([, nome]) => nome)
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
  if (f.emInvestigacao && f.certeza !== 'Exposição por confirmar')
    erro('Para manter uma alegação fora das estatísticas, seleciona «Exposição por confirmar».')
  f.fontes.forEach(ligacao)
  if (f.canal) ligacao(f.canal)
  if (f.tipo && !['Empresa', 'Instituição'].includes(f.tipo)) erro('Seleciona a natureza da entidade.')
  if (f.regiao && !regioes.includes(f.regiao)) erro('Seleciona um distrito ou região autónoma.')
  if ((f.marcos?.length ?? 0) > 20) erro('Indica até 20 acontecimentos na cronologia.')
  for (const m of f.marcos ?? []) {
    if (!m.dia || !m.texto || m.texto.length > 160 || !f.fontes.includes(m.fonte))
      erro(
        'Indica a data, o endereço de uma das fontes da ficha e um texto até 160 caracteres para cada acontecimento.',
      )
  }
  if (f.destaques?.length) {
    const blocos = [f.factos, f.impacto, f.resposta ?? ''].flatMap(paragrafos)
    if (
      f.destaques.length > 12 ||
      f.destaques.some((s) => !s || s.length > 160 || !blocos.some((p) => p.includes(s)))
    )
      erro(
        'Escolhe até 12 excertos exatos, cada um com até 160 caracteres de um parágrafo dos factos, impacto ou resposta.',
      )
  }
  for (const d of [f.incidente, f.detecao, ...(f.marcos ?? []).map((m) => m.dia)]) {
    if (
      d &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(d) ||
        !Number.isFinite(Date.parse(d)) ||
        new Date(d).toISOString().slice(0, 10) !== d ||
        d > hoje())
    )
      erro('Revê as datas da cronologia.')
  }
  if (f.incidente && f.detecao && f.incidente > f.detecao) erro('A deteção não pode anteceder o incidente.')
  if (f.incidente && f.data && f.incidente > f.data) erro('O incidente não pode ser posterior à divulgação.')
  if (
    (f.fornecedor?.length ?? 0) > 100 ||
    (f.resposta?.length ?? 0) > 1800 ||
    (f.certificacao?.length ?? 0) > 120
  )
    erro('Revê o comprimento dos campos adicionais.')
  if (f.fonteCertificado) ligacao(f.fonteCertificado)
  if (f.logotipo && !/^\/logos\/[a-z0-9-]{1,70}\.(png|webp|svg)$/.test(f.logotipo))
    erro('Usa um logótipo local da pasta /logos/.')
  const s = f.sancao
  if (s) {
    if (!Object.hasOwn(situacoes, s.estado) || !Object.hasOwn(ambitos, s.ambito))
      erro(
        'Indica a situação e o território da decisão. Para retirar a referência à coima, limpa todos os respetivos campos.',
      )
    if (
      !s.autoridade ||
      s.autoridade.length > 140 ||
      !s.processo ||
      s.processo.length > 120 ||
      !s.nota ||
      s.nota.length > 950
    )
      erro('Indica a autoridade, a referência do processo e a sua relação com o incidente.')
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(s.data) ||
      !Number.isFinite(Date.parse(s.data)) ||
      new Date(s.data).toISOString().slice(0, 10) !== s.data ||
      s.data > hoje()
    )
      erro('Indica uma data válida para a fonte da decisão, até hoje.')
    if (s.valor && (!temCoima(s) || centimos(s.valor) === null))
      erro(
        'Indica um montante positivo em euros, sem separadores de milhares, apenas para coimas aplicadas ou impugnadas.',
      )
    if (!s.fonte) erro('Indica a fonte pública que associa a decisão a este incidente.')
    ligacao(s.fonte)
    if (s.acompanhamento) ligacao(s.acompanhamento)
  }
  if (!completa) return
  if (!!f.certificacao !== !!f.fonteCertificado) erro('Indica a certificação e a respetiva fonte oficial.')
  const ausentes = camposEmFalta(f)
  if (ausentes.length) erro('Preenche ' + new Intl.ListFormat('pt-PT').format(ausentes) + '.')
}

// Os complementos só se aplicam a esta fonte e a esta notícia. Uma edição manual prevalece.
export function contexto(f: Ficha) {
  const fonte = (parte: string) => f.fontes.some((url) => url.includes(parte)) && !f.contextoEditado
  const tipo =
    f.tipo ||
    (/administração pública/i.test(f.setor) ||
    /^(universidade|município|câmara municipal|instituto público) /i.test(f.entidade)
      ? 'Instituição'
      : 'Empresa')
  const regiao =
    f.regiao || (fonte('_n1785830') ? 'Madeira' : fonte('/ginasio-gofit-sofre-ciberataque-') ? 'Lisboa' : '')
  const incidente =
    f.incidente ||
    (fonte('haveibeenpwned.com/Breach/tapairportugal')
      ? '2022-08-25'
      : fonte('haveibeenpwned.com/Breach/MarketMoveis')
        ? '2023-08-30'
        : '')
  const detecao = f.detecao || (fonte('_n1787631') ? '2026-12-17' : '')
  const fornecedor = f.fornecedor || (fonte('_n1787631') ? 'Prestador externo sem identificação pública' : '')
  return { tipo, regiao, incidente, detecao, fornecedor }
}

export function nomeExato(nome: string, consulta: string) {
  return identificador(nome) === consulta || palabras(nome).join(' ') === consulta
}

// A seleção mantém a ordem de divulgação, para obter a ficha mais recente
// de cada entidade mesmo quando a lista é ordenada por risco ou coima.
export function selecionar(fichas: Publicacao[], p: URLSearchParams) {
  const termos = palabras((p.get('q') ?? '').slice(0, 100)).slice(0, 12)
  const coincide = contiene(termos)
  const consulta = termos.join(' ')
  const obter = (chave: string) => p.get(chave) || ''
  const grupos = obter('repetidas') === '1' ? Map.groupBy(fichas, (f) => f.entidade) : undefined
  const coima = obter('coima')
  const regiao = obter('regiao')
  const tipo = obter('tipo')
  const mes = obter('mes')
  const estado = obter('estado')
  const ano = obter('ano')
  const risco = obter('risco')
  const setor = obter('setor')
  const dado = obter('dados')
  return fichas.filter((f) => {
    if (
      (grupos && grupos.get(f.entidade)!.length < 2) ||
      (mes && f.data.slice(5, 7) !== mes) ||
      (estado && (f.automatica ? 'pendente' : 'revista') !== estado) ||
      (ano && f.data.slice(0, 4) !== ano) ||
      (risco && f.risco !== risco) ||
      (setor && f.setor !== setor) ||
      !correspondeCoima(f.sancao, coima)
    )
      return false
    const info = regiao || tipo || termos.length ? contexto(f) : undefined
    if ((regiao && info?.regiao !== regiao) || (tipo && info?.tipo !== tipo)) return false
    if (!dado && !termos.length) return true
    const dados = dadosParaFiltro(f.dados)
    if (dado && !dados.includes(dado)) return false
    return (
      !termos.length ||
      identificador(f.entidade) === consulta ||
      coincide(normalizar([f.entidade, f.titulo, f.setor, info?.fornecedor, ...dados].join(' ')))
    )
  })
}

export function ordenar(lista: Publicacao[], p: URLSearchParams) {
  const ordem = p.get('ordem')
  if (ordem === 'coima')
    return lista.sort((a, b) => (valorAtual(b.sancao) ?? -1) - (valorAtual(a.sancao) ?? -1))
  if (ordem === 'nome') return lista.sort((a, b) => a.entidade.localeCompare(b.entidade, 'pt-PT'))
  if (ordem === 'antigas') return lista.reverse()
  if (ordem === 'risco') {
    const peso = (r: string) => riesgos.findIndex((x) => x === r)
    return lista.sort((a, b) => peso(a.risco) - peso(b.risco))
  }
  if (ordem === 'recentes' || !p.get('q')) return lista
  const consulta = palabras(p.get('q')!.slice(0, 100)).join(' ')
  return consulta ? priorizarExatas(lista, (f) => nomeExato(f.entidade, consulta)) : lista
}

export function filtrar(fichas: Publicacao[], p: URLSearchParams) {
  return ordenar(selecionar(fichas, p), p)
}
