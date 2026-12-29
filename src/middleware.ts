import { defineMiddleware } from 'astro:middleware'
import { leerCuerpo } from './data/cuerpo.ts'
import { base } from './server/db.ts'
import { sessao } from './server/auth.ts'

export const onRequest = defineMiddleware(async (ctx, next) => {
  const { request, url, cookies, locals } = ctx
  const caminho = url.pathname.replace(/\/+$/, '')
  const admin = caminho === '/admin' || caminho.startsWith('/admin/')
  const login = caminho === '/admin/entrar'
  const post = request.method === 'POST'
  const negar = (status: number, msg: string) =>
    new Response(msg, {
      status,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    })
  if (!['GET', 'HEAD'].includes(request.method) && !(admin && post)) return negar(405, 'Método inválido.')
  if (admin) {
    const origem = process.env.BRECHAS_ORIGIN || url.origin
    if (request.headers.get('host') !== url.host) return negar(403, 'Endereço inválido.')
    if (!process.env.BRECHAS_ORIGIN && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      return negar(403, 'O operador tem de configurar a origem HTTPS do backoffice.')
    if (process.env.BRECHAS_ORIGIN && (!origem.startsWith('https://') || url.origin !== origem))
      return negar(403, 'Origem do backoffice inválida.')
    const s = sessao(base(), cookies.get('bpt_sessao')?.value)
    if (!login && !s)
      return post ? negar(401, 'Sessão expirada. Volta a entrar.') : ctx.redirect('/admin/entrar')
    locals.sessao = s
    if (post) {
      if (request.headers.get('origin') !== origem) return negar(403, 'Origem inválida.')
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded')
        return negar(415, 'Formato de pedido inválido.')
      const corpo = await leerCuerpo(request, login ? 2048 : 110000)
      if (!corpo) return negar(413, 'Pedido demasiado grande.')
      locals.form = new URLSearchParams(new TextDecoder().decode(corpo))
      if (!login && (!s || locals.form.get('csrf') !== s.csrf))
        return negar(403, 'Pedido inválido. Atualiza a página.')
    }
  }
  const resp = await next()
  resp.headers.set('X-Content-Type-Options', 'nosniff')
  resp.headers.set('Referrer-Policy', admin ? 'same-origin' : 'no-referrer')
  resp.headers.set('X-Frame-Options', 'DENY')
  resp.headers.set('Cache-Control', admin ? 'private, no-store' : 'no-store')
  resp.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  if (admin) resp.headers.set('X-Robots-Tag', 'noindex, nofollow')
  if (import.meta.env.PROD)
    resp.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; base-uri 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; form-action 'self'",
    )
  return resp
})
