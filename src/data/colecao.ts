export interface Colecao {
  titulo: string
  rota: string
  indexar: boolean
  itens: string[]
}

export function listaSEO(colecao: Colecao, origem: string) {
  if (!colecao.indexar) return
  return {
    '@type': 'ItemList',
    numberOfItems: colecao.itens.length,
    itemListElement: colecao.itens.map((rota, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: origem + rota,
    })),
  }
}

// O servidor envia os mesmos dados na página completa e na lista parcial.
export function atualizarColecao(colecao: Colecao) {
  const canonica = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!
  const origem = new URL(canonica.href).origin
  const url = origem + colecao.rota
  document.title = colecao.titulo + ' · brechas.pt'
  canonica.href = url
  document.querySelector<HTMLMetaElement>('meta[property="og:title"]')!.content = document.title
  document.querySelector<HTMLMetaElement>('meta[property="og:url"]')!.content = url
  const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]')
  if (colecao.indexar) robots?.remove()
  else if (!robots) {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.append(meta)
  }
  const ld = document.querySelector<HTMLScriptElement>('script[type="application/ld+json"]')!
  ld.textContent = JSON.stringify({
    ...JSON.parse(ld.textContent!),
    name: colecao.titulo,
    headline: colecao.titulo,
    url,
    mainEntity: listaSEO(colecao, origem),
  }).replaceAll('<', '\\u003c')
}
