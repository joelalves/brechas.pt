// O componente Astro da Vercel lê esta função quando inicia a medição.
window.webAnalyticsBeforeSend = (evento) => {
  if (evento.type !== 'pageview') return null
  const url = new URL(evento.url, location.origin)
  if (
    url.origin !== location.origin ||
    url.search ||
    /^\/(?:admin|avisar|verificar|minhas-empresas)(?:\/|$)/.test(url.pathname)
  )
    return null
  return { ...evento, url: url.origin + url.pathname }
}
