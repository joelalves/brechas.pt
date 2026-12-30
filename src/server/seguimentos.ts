import type { ElementNode } from 'ultrahtml'

// O endereço publicado na ficha continua a identificar a prova. Consultar
// diretamente o URL canónico confirmado, sem aceitar destinos de Location.
const comunicadoFeira =
  'https://pgreg-porto.ministeriopublico.pt/destaque/corrupcao-violacao-do-dever-de-sigilo-condenacao-em-1-instancia-ministerio-publico-na'
export function urlSeguimento(url: string) {
  return url === comunicadoFeira ? comunicadoFeira.replace('-1-instancia-', '-1a-instancia-') : url
}

// Os temas WordPress usam "no-sidebar" no body e "sidebar-right" na grelha
// que contém o próprio artigo. Selecionar o texto dentro do bloco editorial
// antes de excluir as barras laterais. Nos outros sites, usar o leitor comum.
export function paragrafoSeguimento(n: ElementNode, url: string) {
  if (n.name !== 'p' && n.name !== 'li') return
  const cinel = url === 'https://w3.cinel.pt/incidente-de-seguranca/'
  if (!cinel && !url.startsWith('https://jornaleconomico.sapo.pt/noticias/')) return
  if (n.name === 'li' && !cinel) return false
  const bloco = cinel ? 'entry-content' : 'single-post__article-body'
  let corpo = false,
    artigo = false,
    nivel = 0
  for (let e: ElementNode | undefined = n; e; e = e.parent?.type === 1 ? e.parent : undefined) {
    if (++nivel > 32) return false
    const classes = e.attributes.class ?? ''
    if (e.name === 'body') break
    if (
      /^(nav|aside|footer|header|form|script|style|template|noscript)$/i.test(e.name) ||
      /comment|sidebar|related|social|newsletter|cookie|recomendad|banner|paywall/i.test(classes) ||
      Object.hasOwn(e.attributes, 'hidden') ||
      e.attributes['aria-hidden'] === 'true'
    )
      return false
    // Os itens podem conter parágrafos. O comunicado do CINEL descreve
    // as medidas de contenção em listas e cada uma só deve entrar uma vez.
    if (e !== n && e.name === 'li') return false
    if (e.name === 'article') {
      if (artigo || !corpo) return false
      artigo = true
    }
    if (classes.split(/\s+/).includes(bloco)) corpo = true
    // O menu do CINEL tem etiquetas não fechadas antes do main.
    if (cinel && e.name === 'main') return artigo
  }
  return !cinel && artigo
}
