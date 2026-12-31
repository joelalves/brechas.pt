// Só endereços de casos individuais e de publicações. Nunca seguir os links do texto.
const estadoX =
  /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(?:[A-Za-z0-9_]{1,15}|i\/web)\/status\/([1-9]\d{0,19})$/
export function publicacaoX(url: string) {
  const id = estadoX.exec(url)?.[1]
  return id ? 'https://x.com/i/status/' + id : undefined
}

export function casoThreat(url: string) {
  const slug = /^https:\/\/(?:www\.)?threat\.pt\/pt\/ciberataques\/([a-z0-9]+(?:-[a-z0-9]+)+)\/?$/.exec(
    url,
  )?.[1]
  if (!slug || slug.length > 200 || /\d{9}/.test(slug)) return
  return 'https://threat.pt/pt/ciberataques/' + slug
}

// Chave de comparação interna. O leitor nunca contacta este endereço.
export function referenciaEditorial(url: string) {
  if (!URL.canParse(url)) return
  const u = new URL(url)
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.pathname === '/') return
  u.hash = ''
  for (const k of [...u.searchParams.keys()])
    if (/^(?:utm_\w+|fbclid|gclid)$/i.test(k)) u.searchParams.delete(k)
  if (/^(?:www\.)?(?:x|twitter)\.com$/.test(u.hostname))
    return publicacaoX(u.origin + u.pathname.replace(/\/$/, ''))
  if (/^(?:www\.)?threat\.pt$/.test(u.hostname)) return casoThreat(u.href)
  if (!u.search && !u.pathname.slice(1).replace(/\/$/, '').includes('/') && u.pathname.length < 16) return
  return u.href.replace(/\/$/, '')
}
