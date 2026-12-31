import type { APIRoute } from 'astro'
import { leerCuerpo } from '../../data/cuerpo.ts'
import { limiteGrok } from '../../server/grok-acesso.ts'
import { assinar, confere } from '../../server/grok-oauth.ts'
import { configuracaoOAuthDev } from '../../server/grok-ponte.ts'
import { validarGrok } from '../../server/grok-pistas.ts'
import { guardarPistas } from '../../server/pistas.ts'
import { abrirRecolha, Conflito } from '../../server/vercel.ts'

export const prerender = false
const vazio = (status: number) => new Response(null, { status })

// A Vercel verifica a identidade OIDC do serviço. Esta segunda verificação
// vincula cada pedido ao conteúdo e ao segredo exclusivo da branch dev.
export const POST: APIRoute = async ({ locals, url, request }) => {
  if (!configuracaoOAuthDev(locals, url)) return vazio(404)
  if (url.search || request.headers.has('origin') || request.headers.has('authorization')) return vazio(403)
  if (request.headers.get('content-type') !== 'application/json') return vazio(415)
  const bytes = await leerCuerpo(request, 16384)
  if (!bytes) return vazio(413)
  const texto = new TextDecoder().decode(bytes)
  if (
    !confere(
      request.headers.get('x-pistas-grok'),
      assinar(process.env.BRECHAS_DEV_OAUTH_LINK!, 'fila:' + texto),
    )
  )
    return vazio(403)

  let lote: ReturnType<typeof validarGrok>
  let verificar: boolean
  try {
    const d = JSON.parse(texto)
    if (
      !Number.isSafeInteger(d?.instante) ||
      Math.abs(Date.now() - d.instante) > 30000 ||
      typeof d.nonce !== 'string' ||
      !/^[a-f0-9]{32}$/.test(d.nonce)
    )
      return vazio(403)
    verificar = d.operacao === 'verificar'
    if (!verificar && d.operacao !== 'entregar') return vazio(400)
    lote = validarGrok(d.lote)
    if (lote.simular || (verificar && lote.total !== 0)) return vazio(400)
  } catch {
    return vazio(400)
  }

  const log = locals.log
  log?.fase('leitura')
  const edicao = await abrirRecolha(log).catch(() => undefined)
  if (!edicao) return vazio(503)
  const { db } = edicao
  try {
    if (verificar) return Response.json({ ambiente: 'dev', pronta: true })
    const { total, pistas } = lote
    // O pedido repetido não altera uma pista existente, arquivada ou associada.
    // O limite e a inserção ficam na mesma versão da réplica, protegida por ETag.
    const novas = pistas.length
      ? guardarPistas(
          db,
          [
            {
              id: 'grok',
              nome: 'Grok',
              lidas: total,
              selecionadas: [],
              falhou: false,
              pistas,
            },
          ],
          undefined,
          undefined,
          'apenas-inserir',
        )
      : 0
    if (novas) {
      const dia = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' })
      db.exec(
        'CREATE TABLE IF NOT EXISTS grok_fila_dia (id INTEGER PRIMARY KEY CHECK(id=1), dia TEXT NOT NULL, total INTEGER NOT NULL) STRICT',
      )
      const anteriores = db.prepare('SELECT total FROM grok_fila_dia WHERE id=1 AND dia=?').get(dia)
      const soma = Number(anteriores?.total ?? 0) + novas
      if (soma > limiteGrok) {
        log?.pistasGrok('limite', total)
        return vazio(429)
      }
      db.prepare('INSERT OR REPLACE INTO grok_fila_dia(id,dia,total) VALUES(1,?,?)').run(dia, soma)
      log?.fase('escrita')
      await edicao.confirmar()
    }
    log?.pistasGrok('concluida', total, novas, total - novas)
    return Response.json({ ambiente: 'dev', inseridas: novas })
  } catch (e) {
    return vazio(e instanceof Conflito ? 409 : 503)
  } finally {
    db.close()
  }
}
