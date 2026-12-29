import type { APIRoute } from 'astro'
import { base } from '../../server/db.ts'
import { sair } from '../../server/auth.ts'
export const POST: APIRoute = ({ cookies, redirect, locals }) => {
  if (!locals.sessao || locals.form?.get('csrf') !== locals.sessao.csrf)
    return new Response(null, { status: 403 })
  sair(base(), cookies.get('bpt_sessao')!.value)
  cookies.delete('bpt_sessao', { path: '/admin' })
  return redirect('/admin/entrar', 303)
}
