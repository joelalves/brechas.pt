import { normalizar } from '../data/busqueda.ts'

export const limpar = (s: string) =>
  normalizar(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bccdr (?:do )?centro\b/g, 'ccdrc')
    .replace(/\bdominios pt\b/g, 'dominiospt')
    .replace(/\b(?:s a|sa|lda|unipessoal|sgps|plc|ltd|portugal)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
export const contem = (texto: string, nome: string) => (' ' + texto + ' ').includes(' ' + nome + ' ')
export const proximas = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * 86400000
// O RSS pode datar o episódio e a imprensa datar o comunicado. Comparar apenas
// datas declaradas, sem aumentar a janela por mera semelhança dos nomes.
type Datas = { data: string; incidente?: string }
export function mesmoPeriodo(a: Datas, b: Datas) {
  if (a.incidente && b.incidente) return a.incidente === b.incidente
  return proximas(a.data, b.data) || a.incidente === b.data || b.incidente === a.data
}

export function entidadeThreat(titulo: string) {
  if (!titulo.startsWith('THREAT.PT · ')) return
  const nome = titulo
    .slice('THREAT.PT · '.length)
    .split(/\s+(?:·|—|alegadamente|alegad[ao]s?\b)|\s*\(/i)[0]
    .trim()
  if (
    !nome ||
    nome.length > 100 ||
    /[<>@:/\\]|\d{9}/.test(nome) ||
    /^(?:dados de|potencial|alerta|alegad|desconhecid|exposi)/.test(limpar(nome))
  )
    return
  if (nomesEntidade(nome).length || /^[A-Z]{3}$/.test(nome)) return nome
}
const generico =
  /^(grupo|empresa|banco|seguradora|hospital|municipio|instituicao|universidade|servico|dados|clientes|entidade|organizacao|nacional|grupo empresarial|empresa portuguesa|instituicao financeira|empresa nacional|banco portugues|dados pessoais|fuga de dados|portal|camara municipal|administracao publica|servicos online|desconhecid[oa])$/
function nomeUtil(s: string) {
  return s.length >= 4 && /[a-z]/.test(s) && !generico.test(s)
}

// Guardar o nome completo. Uma forma abreviada só vale com limites de palavra
// e os outros critérios do incidente. Não aceitar uma parte de um nome composto.
export function nomesEntidade(s: string) {
  const nome = limpar(s)
  const nomes = new Set([nome])
  const curto = nome.replace(/^(?:seguradora|grupo|banco) /, '')
  if (curto.length >= 5 && !/^(?:de |do |da |dos |das |e |seguros |comercial |nacional )/.test(curto))
    nomes.add(curto)
  // Na forma "SIGLA · Nome do serviço", a sigla sozinha não identifica o serviço.
  const servico = /^[A-Z0-9]{2,8}\s*·\s*(.+)$/.exec(s.trim())?.[1]
  if (servico && limpar(servico).split(' ').length >= 2) nomes.add(limpar(servico))
  return [...nomes].filter(nomeUtil)
}
