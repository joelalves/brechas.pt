import type { Publicacao } from './registro.ts'

export const situacoes = {
  aplicada: 'Coima aplicada',
  impugnada: 'Coima impugnada',
  anulada: 'Coima anulada',
  'sem-coima': 'Decisão sem coima',
  investigacao: 'Em investigação',
} as const
export const ambitos = { PT: 'Portugal', externo: 'Outros países' } as const
export interface Sancao {
  estado: keyof typeof situacoes
  ambito: keyof typeof ambitos
  processo: string
  autoridade: string
  data: string
  valor: string
  fonte: string
  acompanhamento: string
  nota: string
}

// Os formulários conservam o texto até à validação. Somar sempre em cêntimos.
export function centimos(valor: string) {
  if (!/^(?:0|[1-9]\d{0,10})(?:[.,]\d{1,2})?$/.test(valor)) return null
  const [unidades, fracao = ''] = valor.split(/[.,]/)
  const n = Number(unidades) * 100 + Number(fracao.padEnd(2, '0'))
  return n > 0 ? n : null
}
export const euros = (n: number) =>
  (n / 100).toLocaleString('pt-PT', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: n % 100 ? 2 : 0,
  })
export const temCoima = (s?: Sancao | null) => s?.estado === 'aplicada' || s?.estado === 'impugnada'
export const valorAtual = (s?: Sancao | null) => (s && temCoima(s) ? centimos(s.valor) : null)
export const situacao = (s?: Sancao | null) => (s ? situacoes[s.estado] : 'Sem informação no registo')
export function textoCoima(s?: Sancao | null) {
  const valor = valorAtual(s)
  if (!s) return 'Coima · Sem informação no registo'
  if (!temCoima(s)) return s.estado === 'investigacao' ? 'Coima · Em investigação' : situacao(s)
  return [
    situacao(s),
    valor === null ? 'Valor não divulgado' : euros(valor),
    s.ambito === 'externo' ? 'internacional' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

export const chaveProcesso = (s: Sancao) => s.ambito + '/' + s.processo.toUpperCase().replace(/\s+/gu, '')
export const filtrosCoima = {
  com: 'Com coima',
  impugnada: 'Coima impugnada',
  'sem-coima': 'Decisão sem coima',
  anulada: 'Coima anulada',
  investigacao: 'Em investigação',
  desconhecida: 'Sem informação sobre coima',
}
export function correspondeCoima(s: Sancao | null | undefined, filtro: string) {
  if (!filtro) return true
  if (filtro === 'com') return temCoima(s)
  if (filtro === 'desconhecida') return !s
  return s?.estado === filtro
}

export function resumoCoimas(lista: Publicacao[]) {
  const documentadas = lista
    .filter((f): f is Publicacao & { sancao: Sancao } => !!f.sancao)
    .sort((a, b) => b.sancao.data.localeCompare(a.sancao.data))
  const processos = [...Map.groupBy(documentadas, (f) => chaveProcesso(f.sancao)).values()].map(
    (grupo) => grupo[0],
  )
  const coimas = processos.filter((f) => temCoima(f.sancao))
  const territorios = (Object.keys(ambitos) as Array<keyof typeof ambitos>).map((ambito) => {
    const decisoes = coimas.filter((f) => f.sancao.ambito === ambito)
    const conhecidos = decisoes.map((f) => valorAtual(f.sancao)).filter((n) => n !== null)
    return {
      ambito,
      nome: ambitos[ambito],
      numero: decisoes.length,
      impugnadas: decisoes.filter((f) => f.sancao.estado === 'impugnada').length,
      comValor: conhecidos.length,
      total: conhecidos.length ? conhecidos.reduce((s, n) => s + n, 0) : null,
    }
  })
  return {
    processos,
    territorios,
    casos: lista.length,
    comCoima: documentadas.filter((f) => temCoima(f.sancao)).length,
    semDados: lista.length - documentadas.length,
    semCoima: documentadas.filter((f) => f.sancao.estado === 'sem-coima').length,
    anuladas: documentadas.filter((f) => f.sancao.estado === 'anulada').length,
    emAnalise: documentadas.filter((f) => f.sancao.estado === 'investigacao').length,
  }
}

export function camposCoima(s?: Sancao | null) {
  const n = valorAtual(s)
  return {
    coima_estado: s?.estado ?? 'desconhecida',
    coima_eur: n === null ? null : n / 100,
    coima_ambito: s?.ambito ?? '',
    coima_processo: s?.processo ?? '',
    coima_autoridade: s?.autoridade ?? '',
    coima_data_fonte: s?.data ?? '',
    coima_fonte: s?.fonte ?? '',
    coima_acompanhamento: s?.acompanhamento ?? '',
    coima_nota: s?.nota ?? '',
  }
}
