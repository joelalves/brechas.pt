// Cada lista define o tamanho da página e filtra os resultados antes de os contar.
export function paginacao(total: number, pagina: string | null, tamanho: number) {
  const paginas = Math.max(1, Math.ceil(total / tamanho))
  const pedida = Number(pagina)
  const atual = Number.isSafeInteger(pedida) && pedida > 0 ? Math.min(pedida, paginas) : 1
  const inicio = (atual - 1) * tamanho
  return { atual, paginas, total, inicio, fim: Math.min(total, inicio + tamanho) }
}
