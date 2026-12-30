import type { APIRoute } from 'astro'
import { timingSafeEqual } from 'node:crypto'
import { leerCuerpo } from '../../data/cuerpo.ts'
import { executarRecolha, horaAgendada } from '../../server/execucao.ts'
import { resumoIA } from '../../server/recolha'
import { configuracao, Conflito } from '../../server/vercel.ts'

function autorizado(cabecalho: string | null) {
  const segredo = process.env.CRON_SECRET
  if (!segredo || segredo.length < 24 || !cabecalho) return false
  const esperado = Buffer.from('Bearer ' + segredo)
  const recebido = Buffer.from(cabecalho)
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido)
}
const responder = (status: number, dados: object) =>
  Response.json(dados, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
  })

// Esta credencial só inicia uma recolha de fontes instaladas. Não é uma sessão
// editorial e não permite escolher o que escrever, a base, o URL ou o ambiente.
export const POST: APIRoute = async ({ request, locals: { log } }) => {
  log?.fase('acesso')
  if (request.method !== 'POST' || !autorizado(request.headers.get('authorization')))
    return responder(401, { erro: 'Sem acesso.' })
  if (
    !import.meta.env.BRECHAS_VERCEL ||
    process.env.VERCEL_ENV !== 'production' ||
    !configuracao(process.env).persistente
  )
    return responder(503, { erro: 'Recolha inativa.' })
  if (new URL(request.url).search || (await leerCuerpo(request, 0)) === null)
    return responder(400, { erro: 'Esta operação não aceita parâmetros nem conteúdo.' })
  const hora = horaAgendada()
  if (!hora) {
    log?.ignorarRecolha('fora_do_horario')
    return responder(200, { estado: 'fora do horário', publicadas: 0, atualizadas: 0 })
  }
  try {
    const r = await executarRecolha(log, hora)
    if (typeof r === 'string') return responder(200, { estado: r, publicadas: 0, atualizadas: 0 })
    // O consumo e os motivos das pendências ficam nos logs e no painel privado.
    return responder(r.fontes.every((f) => f.falhou) ? 503 : 200, {
      ...r,
      ia: r.ia && resumoIA(r.ia),
      triagemPistas: r.triagemPistas && { ...r.triagemPistas, motivos: undefined },
    })
  } catch (e) {
    return responder(e instanceof Conflito ? 409 : 503, { erro: 'Não foi possível concluir a recolha.' })
  }
}
// Os clientes antigos não podem desencadear escritas por GET.
export const GET: APIRoute = () => responder(405, { erro: 'Usa POST.' })
