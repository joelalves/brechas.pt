/** Pesquisa do registo original, com as expressões usadas em Portugal. */
export function normalizar(s: string) {
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 127)
      return s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase().trim()
  }
  return s.toLowerCase().trim()
}

const expressoes: [RegExp, string][] = [
  [/\b(?:numero de )?identificacao fiscal\b/g, 'nif'],
  [/\b(?:numero de )?contribuinte\b/g, 'nif'],
  [/\bcorreios? elec?tronicos?\b/g, 'email'],
  [/\b(?:numeros? de )?contas? bancarias?\b/g, 'iban'],
  [/\bnumeros? de (telefones?|telemoveis|telemovel)\b/g, '$1'],
  [/\bpalavras? passe\b/g, 'palavra-passe'],
]

export function palabras(q?: string) {
  if (!q) return []
  let texto = normalizar(q)
  for (const [expressao, termo] of expressoes) texto = texto.replace(expressao, termo)
  const limpas = texto
    .split(/[\s,;]+/)
    .map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean)
  return limpas.length ? limpas : texto.split(/\s+/).filter(Boolean)
}

const equivalentes = [
  ['telemovel', 'telemoveis', 'telefone', 'movel'],
  ['nif', 'contribuinte', 'identificacao fiscal'],
  ['morada', 'endereco', 'domicilio'],
  ['camara', 'municipio'],
  ['correio', 'email', 'e-mail', 'mail'],
  ['password', 'palavra-passe', 'palavras-passe', 'senha'],
  ['iban', 'conta bancaria', 'contas bancarias'],
  ['financas', 'autoridade tributaria'],
]
const formas = (p: string) => [p, p + 's', p.replace(/s$/, '')]
function compilar(p: string) {
  if (!/^[a-z-]{3,}$/.test(p)) return undefined
  const proprias = formas(p)
  const grupo = equivalentes.find((g) => g.some((e) => proprias.includes(e))) ?? []
  // A pesquisa literal já encontra as formas que incluem o termo.
  const outras = [...new Set([...proprias, ...grupo.flatMap(formas)])].filter((v) => !v.includes(p))
  return outras.length ? new RegExp(`\\b(${outras.join('|')})\\b`) : undefined
}

// Compilar uma vez os termos conhecidos, incluindo as expressões com várias palavras.
// As pesquisas livres nunca ficam guardadas entre pedidos.
const conhecidos = new Map([...new Set(equivalentes.flat().flatMap(formas))].map((p) => [p, compilar(p)]))
const variantes = (p: string) => (conhecidos.has(p) ? conhecidos.get(p) : compilar(p))

/** O texto normalizado deve conter todos os termos, em qualquer ordem. */
export function contiene(buscadas: string[]) {
  const padroes = buscadas.map(variantes)
  return (texto: string) => buscadas.every((p, i) => texto.includes(p) || !!padroes[i]?.test(texto))
}

// Partição estável antes da paginação, inclusive para o limite do catálogo MCP.
export function priorizarExatas<T>(lista: T[], exata: (item: T) => boolean) {
  const primeiras: T[] = []
  const outras: T[] = []
  for (const item of lista) (exata(item) ? primeiras : outras).push(item)
  return primeiras.length ? primeiras.concat(outras) : lista
}
