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
export const GET: APIRoute = async ({ request, locals: { log } }) => {
  log?.fase('acesso')
  const responder = (status: number, dados: object) =>
    Response.json(dados, {
      status,
      headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
    })
  if (request.method !== 'GET' || !autorizado(request.headers.get('authorization')))
    return responder(401, { erro: 'Sem acesso.' })
  if (
    !import.meta.env.BRECHAS_VERCEL ||
    process.env.VERCEL_ENV !== 'production' ||
    !configuracao(process.env).editar
  )
    return responder(503, { erro: 'Recolha inativa.' })
  log?.iniciarRecolha('diaria')
  const resultados = await recolher()
  log?.contarFontes(resultados)
  // A recolha é idempotente. Se houver uma edição concorrente, repete apenas
  // a integração contra uma nova leitura, sem repetir pedidos às fontes.
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      log?.fase('leitura')
      const edicao = await abrirRecolha()
      try {
        log?.fase('integracao')
        const r = integrar(edicao.db, resultados, 'diária')
        log?.fase('escrita')
        await edicao.confirmar()
        log?.integracao(r)
        const falhou = r.fontes.every((f) => f.falhou)
        if (falhou) log?.fase('fontes')
        return responder(falhou ? 503 : 200, r)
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
