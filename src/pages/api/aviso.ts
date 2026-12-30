import type { APIRoute } from 'astro'
import { base } from '../../server/db.ts'
import { abrirRecolha, configuracao, Conflito } from '../../server/vercel.ts'
import { receber } from '../../server/avisos.ts'
import { leerCuerpo } from '../../data/cuerpo.ts'
export const POST: APIRoute = async ({ request, locals, url }) => {
  const resp = (status: number) => Response.json({ recebido: status === 201 }, { status })
  const cloud = import.meta.env.BRECHAS_VERCEL ? configuracao(process.env) : null
  if (locals.semEdicao || locals.dev) return resp(503)
  const site = cloud?.origem || process.env.BRECHAS_ORIGIN || url.origin
  if (
    request.headers.get('origin') !== site ||
    url.origin !== site ||
    (!site.startsWith('https://') && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    return resp(403)
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return resp(415)
  let v
  try {
    const bytes = await leerCuerpo(request, 18000)
    if (!bytes) return resp(413)
    v = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return resp(400)
  }
  try {
    if (!cloud) return resp(receber(base(), v))
    locals.log?.fase('leitura')
    const edicao = await abrirRecolha(locals.log)
    try {
      locals.log?.fase('aplicacao')
      const estado = receber(edicao.db, v)
      if (estado === 201) {
        locals.log?.fase('escrita')
        await edicao.confirmar()
      }
      return resp(estado)
    } finally {
      edicao.db.close()
    }
  } catch (e) {
    return resp(e instanceof Conflito ? 409 : 503)
  }
}
