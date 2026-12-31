import { randomBytes, randomUUID } from 'node:crypto'
import { leerCuerpo } from '../../src/data/cuerpo.ts'
import { simularMcpGrok } from '../../src/server/grok-simulacao.ts'
import {
  ambito,
  assinar,
  clienteValido,
  confere,
  emissor,
  hash,
  parametrosGrok,
  pedidoAutorizacao,
  portal,
  recurso,
  retorno,
  segredoValido,
  unico,
} from '../../src/server/grok-oauth.ts'
import { cofre, type Cofre } from './estado.ts'

const validade = 3600
const metadados = {
  issuer: emissor,
  authorization_endpoint: emissor + '/oauth/authorize',
  token_endpoint: emissor + '/oauth/token',
  token_endpoint_auth_methods_supported: ['none'],
  grant_types_supported: ['authorization_code'],
  response_types_supported: ['code'],
  code_challenge_methods_supported: ['S256'],
  scopes_supported: [ambito],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
}
const protegido = {
  resource: recurso,
  authorization_servers: [emissor],
  scopes_supported: [ambito],
  bearer_methods_supported: ['header'],
  resource_name: 'Brechas.pt · Simulação DEV',
}

const vazio = (status: number, headers?: Record<string, string>) => new Response(null, { status, headers })
const falha = (error: string, status = 400) => Response.json({ error }, { status })
const desafio = () =>
  vazio(401, {
    'WWW-Authenticate':
      'Bearer realm="brechas-mcp-dev", resource_metadata="' +
      emissor +
      '/.well-known/oauth-protected-resource/mcp", scope="' +
      ambito +
      '"',
  })
async function texto(req: Request, tipo: string) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== tipo) return
  const corpo = await leerCuerpo(req, 8192)
  if (!corpo) return
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(corpo)
  } catch {
    return
  }
}

// A assinatura recusa credenciais inventadas antes de consultar o armazenamento.
// O registo privado continua a decidir validade, uso único e revogação.
function emitir(segredo: string, tipo: 'codigo' | 'acesso') {
  const n = randomBytes(32).toString('base64url')
  return n + '.' + assinar(segredo, tipo + ':' + n)
}
function formato(valor: string | null, segredo: string, tipo: 'codigo' | 'acesso'): valor is string {
  if (!valor || !/^[\w-]{43}\.[\w-]{43}$/.test(valor)) return false
  return confere(valor.slice(44), assinar(segredo, tipo + ':' + valor.slice(0, 43)))
}

async function decidir(req: Request, segredo: string, bd: Cofre) {
  const corpo = await texto(req, 'application/json')
  if (!corpo || !confere(req.headers.get('x-decisao-grok'), assinar(segredo, 'decisao:' + corpo)))
    return vazio(403)
  const d = JSON.parse(corpo)
  if (
    !Number.isSafeInteger(d?.instante) ||
    Math.abs(Date.now() - d.instante) > 30000 ||
    !/^[a-f0-9]{32}$/.test(d.nonce)
  )
    return vazio(403)
  if (d.operacao === 'revogar') {
    if (!(await bd.guardar({ tipo: 'revogado', instante: Date.now() }))) return vazio(503)
    return vazio(204)
  }
  if (
    d.operacao !== 'autorizar' ||
    !clienteValido(d.cliente) ||
    typeof d.desafio !== 'string' ||
    !/^[\w-]{43}$/.test(d.desafio)
  )
    return vazio(400)
  const code = emitir(segredo, 'codigo')
  const ok = await bd.guardar({
    tipo: 'codigo',
    resumo: hash(code),
    expira: Date.now() + 120000,
    cliente: d.cliente,
    desafio: d.desafio,
  })
  return ok ? Response.json({ code }) : vazio(503)
}
async function trocar(req: Request, segredo: string, bd: Cofre) {
  const corpo = await texto(req, 'application/x-www-form-urlencoded')
  if (!corpo) return falha('invalid_request')
  const p = new URLSearchParams(corpo)
  if (!unico(p) || p.has('client_secret') || req.headers.has('authorization')) return falha('invalid_request')
  if (p.get('grant_type') !== 'authorization_code') return falha('unsupported_grant_type')
  if (!clienteValido(p.get('client_id'))) return falha('invalid_client')
  if (p.has('resource') && p.get('resource') !== recurso) return falha('invalid_target')
  if (p.has('scope') && p.get('scope') !== ambito) return falha('invalid_scope')
  const code = p.get('code'),
    verificador = p.get('code_verifier')
  if (
    !formato(code, segredo, 'codigo') ||
    (p.has('redirect_uri') && p.get('redirect_uri') !== retorno) ||
    !verificador ||
    !/^[a-zA-Z0-9._~-]{43,128}$/.test(verificador)
  )
    return falha('invalid_grant')
  const etag = await bd.versao()
  const registo = await bd.ler()
  if (
    !etag ||
    registo?.tipo !== 'codigo' ||
    registo.expira <= Date.now() ||
    p.get('client_id') !== registo.cliente ||
    !confere(hash(code), registo.resumo) ||
    !confere(hash(verificador), registo.desafio)
  )
    return falha('invalid_grant')
  const token = emitir(segredo, 'acesso')
  if (
    !(await bd.guardar({ tipo: 'acesso', expira: Date.now() + validade * 1000, resumo: hash(token) }, etag))
  )
    return falha('invalid_grant')
  return Response.json({ token_type: 'Bearer', access_token: token, expires_in: validade, scope: ambito })
}

type Medidas = { estado: string; recebidas: number; repetidas: number }
async function processar(req: Request, url: URL, segredo: string, bd: Cofre, medir: (m: Medidas) => void) {
  const caminho = url.pathname
  if (url.origin !== emissor || !segredoValido(segredo)) return vazio(404)
  // A plataforma pode acrescentar parâmetros de encaminhamento. Nunca aceitar
  // credenciais no URL. A troca usa o corpo e o MCP só aceita Bearer no cabeçalho.
  if (
    [...url.searchParams.keys()].some((k) =>
      /^(?:access_token|token|key|api_key|client_secret|code|code_verifier|authorization|refresh_token)$/i.test(
        k,
      ),
    )
  )
    return falha('invalid_request')
  if (caminho === '/mcp') {
    if (req.headers.has('origin') && ![emissor, 'https://grok.com'].includes(req.headers.get('origin')!))
      return vazio(403)
    const valor = /^Bearer (.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? null
    if (!formato(valor, segredo, 'acesso') || req.headers.has('x-api-key')) return desafio()
    const atual = await bd.ler()
    if (atual?.tipo !== 'acesso' || atual.expira <= Date.now() || !confere(hash(valor), atual.resumo))
      return desafio()
    if (req.method !== 'POST') return vazio(405, { Allow: 'POST' })
    return simularMcpGrok(req, (estado, recebidas, repetidas) => medir({ estado, recebidas, repetidas }))
  }
  if (caminho === '/interno/decisao' || caminho === '/oauth/token') {
    if (req.method !== 'POST') return vazio(405, { Allow: 'POST' })
    return caminho === '/oauth/token' ? trocar(req, segredo, bd) : decidir(req, segredo, bd)
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return vazio(405, { Allow: 'GET, HEAD' })
  if (caminho === '/.well-known/oauth-authorization-server') return Response.json(metadados)
  if (
    caminho === '/.well-known/oauth-protected-resource/mcp' ||
    caminho === '/.well-known/oauth-protected-resource'
  )
    return Response.json(protegido)
  if (caminho === '/oauth/authorize') {
    const p = pedidoAutorizacao(url.searchParams)
    if (!p) return falha('invalid_request')
    return vazio(302, { Location: portal + '/oauth/authorize?' + parametrosGrok(p) })
  }
  if (caminho === '/') return Response.json({ service: 'Brechas.pt DEV', scope: ambito, resource: recurso })
  return vazio(404)
}

export async function atender(req: Request, segredo: string, bd: Cofre) {
  const inicio = performance.now(),
    pedido = randomUUID()
  let resposta: Response, medidas: Medidas | undefined
  const url = new URL(req.url)
  try {
    resposta = await processar(req, url, segredo, bd, (m) => {
      medidas = m
    })
  } catch {
    resposta = falha('temporarily_unavailable', 503)
  }
  const rota = ['/mcp', '/oauth/token', '/oauth/authorize', '/interno/decisao'].includes(url.pathname)
    ? url.pathname
    : 'outra'
  console.info(
    JSON.stringify({
      evento: 'mcp.grok.dev',
      pedido,
      rota,
      status: resposta.status,
      duracao_ms: Math.round(performance.now() - inicio),
      ...medidas,
    }),
  )
  resposta.headers.set('Cache-Control', 'private, no-store')
  resposta.headers.set('X-Brechas-Pedido', pedido)
  resposta.headers.set('X-Content-Type-Options', 'nosniff')
  resposta.headers.set('X-Robots-Tag', 'noindex, nofollow')
  resposta.headers.set('Referrer-Policy', 'no-referrer')
  resposta.headers.set(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  )
  return resposta
}

export default {
  fetch(req: Request) {
    return atender(req, process.env.BRECHAS_DEV_OAUTH_LINK ?? '', cofre)
  },
}
