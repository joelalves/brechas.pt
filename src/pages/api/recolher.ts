import type { APIRoute } from 'astro'
import { timingSafeEqual, randomUUID } from 'node:crypto'
import { leerCuerpo } from '../../data/cuerpo.ts'
import { integrar } from '../../server/recolha.ts'
import { permitido } from '../../server/observacao.ts'
import { concluida, preparar, type Ronda } from '../../server/ronda.ts'
import { abrirRecolha, configuracao, Conflito } from '../../server/vercel.ts'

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
  if (!permitido()) return responder(200, { estado: 'pausa' })
  const hora = new Date().toISOString().slice(0, 13)
  let ronda: Ronda | undefined
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      log?.fase('leitura')
      const edicao = await abrirRecolha()
      try {
        if (concluida(edicao.db, hora))
          return responder(200, { estado: 'já concluída', publicadas: 0, atualizadas: 0 })
        if (!ronda) {
          log?.iniciarRecolha('horaria')
          ronda = await preparar(edicao.db, log?.id ?? randomUUID(), hora)
          log?.contarFontes(ronda.resultados)
        }
        // Nova imagem após conflito. Só sobrevivem propostas para a mesma versão lida.
        log?.fase('integracao')
        const r = integrar(edicao.db, ronda.resultados, 'horária', false, ronda)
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
      return responder(e instanceof Conflito ? 409 : 503, { erro: 'Não foi possível concluir a recolha.' })
    }
  }
  return responder(503, { erro: 'Recolha incompleta.' })
}
// Os clientes antigos não podem desencadear escritas por GET.
export const GET: APIRoute = () => responder(405, { erro: 'Usa POST.' })
