import type { APIRoute } from 'astro'
import { lerRegisto } from '../server/registo-publico'
import { Indisponivel } from '../server/vercel'
import { origem } from '../data/publico'
import { responderMcp } from '../server/transporte-mcp'
import { ArgumentoInvalido, buscar, herramienta, type Catalogo } from '../data/mcp'

export const prerender = false

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }

export const ALL: APIRoute = async ({ request, locals, url }) => {
  // As pesquisas válidas do mesmo lote consultam a mesma versão do registo.
  let leitura: ReturnType<Catalogo['fichas']> | undefined
  const site: Catalogo = {
    base: origem(url),
    fichas: () => (leitura ??= lerRegisto(locals).then((r) => r.publicacoes)),
  }
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== site.base) return new Response(null, { status: 403 })

  // Quien abre la dirección en el navegador llega a las instrucciones. Los asistentes no piden HTML.
  if (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'))
    return new Response(null, { status: 303, headers: { ...headers, Location: '/conectar' } })
  if (request.method !== 'POST')
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST, OPTIONS' } })
  return responderMcp(request, {
    servidor: { name: 'brechas-pt', title: 'brechas.pt', version: '1.1.0' },
    ferramenta: herramienta,
    publica: true,
    async executar(argumentos) {
      // Los errores se devuelven como resultado: el modelo lee el motivo y puede corregir la búsqueda.
      const error = (text: string) => ({ isError: true, content: [{ type: 'text', text }] })
      try {
        const datos = await buscar(argumentos, site)
        return { structuredContent: datos, content: [{ type: 'text', text: JSON.stringify(datos) }] }
      } catch (motivo) {
        if (motivo instanceof Indisponivel) throw motivo
        if (motivo instanceof ArgumentoInvalido) return error(motivo.message)
        return error('The register is not available right now. Try again later.')
      }
    },
  })
}
