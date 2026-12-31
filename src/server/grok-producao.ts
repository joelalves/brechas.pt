import type { APIRoute } from 'astro'
import { criarAcessoGrok, credenciaisNoUrl } from './grok-acesso.ts'
import { cofreGrok } from './grok-cofre.ts'
import { diarioProducao } from './grok-diario.ts'
import { perfilProducao, producao, segredoValido } from './grok-oauth.ts'

// O domínio principal é o único emissor. Nem aliases, nem um Preview com
// configuração errada podem emitir códigos ou consultar o diário de produção.
export function chaveProducao() {
  const env = process.env
  const segredo = env.BRECHAS_MCP_AUTH_KEY
  const origem = env.BRECHAS_ORIGIN || 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL
  if (
    env.VERCEL_ENV !== 'production' ||
    origem !== producao ||
    env.BRECHAS_DEV_OAUTH_LINK ||
    !segredoValido(segredo) ||
    !(env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID) ||
    !env.BRECHAS_ADMIN_PASSWORD ||
    env.BRECHAS_ADMIN_PASSWORD.trim().length < 15 ||
    env.BRECHAS_ADMIN_PASSWORD.length > 256 ||
    segredo === env.BRECHAS_ADMIN_PASSWORD ||
    segredo === env.CRON_SECRET ||
    segredo === env.BLOB_READ_WRITE_TOKEN
  )
    return
  return segredo
}

const cofre = cofreGrok(true)
const acesso = criarAcessoGrok(perfilProducao)

export async function consentirProducao(pedido: { cliente: string; desafio: string }) {
  const segredo = chaveProducao()
  if (!segredo) throw Error()
  return acesso.autorizar(cofre, segredo, pedido)
}
export async function revogarProducao() {
  if (!chaveProducao() || !(await cofre.guardar({ tipo: 'revogado', instante: Date.now() }))) throw Error()
}

// Rotas públicas de descoberta e entrada autenticada. Não existe uma rota
// HTTP para ler a fila de produção, autorizar sem sessão ou obter a chave.
export const responderGrok: APIRoute = async ({ request, locals, url }) => {
  const autenticacao = chaveProducao()
  if (!autenticacao || url.origin !== producao || locals.semEdicao || locals.dev)
    return new Response(null, { status: 404 })
  if (credenciaisNoUrl(url)) return Response.json({ error: 'invalid_request' }, { status: 400 })
  const rota = url.pathname
  try {
    if (rota === '/mcp/grok')
      return await acesso.mcp(request, { autenticacao }, cofre, diarioProducao, (m) =>
        locals.log?.rececaoGrok(m),
      )
    if (rota === '/oauth/token') {
      if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
      return await acesso.trocar(request, { autenticacao }, cofre)
    }
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (rota === '/.well-known/oauth-authorization-server') return Response.json(acesso.metadados)
      if (
        rota === '/.well-known/oauth-protected-resource/mcp/grok' ||
        rota === '/.well-known/oauth-protected-resource'
      )
        return Response.json(acesso.protegido)
    }
    return new Response(null, { status: 404 })
  } catch {
    return Response.json({ error: 'temporarily_unavailable' }, { status: 503 })
  }
}
