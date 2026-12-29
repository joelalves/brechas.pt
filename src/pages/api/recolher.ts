import type { APIRoute } from 'astro'
import { timingSafeEqual } from 'node:crypto'
import { recolher } from '../../server/fontes.ts'
import { integrar } from '../../server/recolha.ts'
import { abrirRecolha, configuracao, Conflito } from '../../server/vercel.ts'

function autorizado(cabecalho: string | null) {
  const segredo = process.env.CRON_SECRET
  if (!segredo || segredo.length < 24 || !cabecalho) return false
  const esperado = Buffer.from('Bearer ' + segredo)
  const recebido = Buffer.from(cabecalho)
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido)
}
export const GET: APIRoute = async ({ request }) => {
  const responder = (status: number, dados: object) =>
    Response.json(dados, {
      status,
      headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
    })
  if (request.method !== 'GET' || !autorizado(request.headers.get('authorization')))
    return responder(401, { erro: 'Sem acesso.' })
  if (!import.meta.env.BRECHAS_VERCEL || !configuracao(process.env).editar)
    return responder(503, { erro: 'Recolha inativa.' })
  const resultados = await recolher()
  // A recolha é idempotente. Se houver uma edição concorrente, repete apenas
  // a integração contra uma nova leitura, sem repetir pedidos às fontes.
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const edicao = await abrirRecolha()
      try {
        const r = integrar(edicao.db, resultados, 'diária')
        await edicao.confirmar()
        return responder(r.fontes.every((f) => f.falhou) ? 503 : 200, r)
      } finally {
        edicao.db.close()
      }
    } catch (e) {
      if (e instanceof Conflito && !tentativa) continue
      return responder(e instanceof Conflito ? 409 : 503, { erro: 'Não foi possível guardar a recolha.' })
    }
  }
  return responder(503, { erro: 'Recolha incompleta.' })
}
