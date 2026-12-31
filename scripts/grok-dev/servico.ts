import { randomUUID } from 'node:crypto'
import {
  assinar,
  clienteValido,
  confere,
  emissor,
  parametrosGrok,
  pedidoAutorizacao,
  portal,
  perfilDev,
  recursoTeste,
  ambitoTeste,
  segredoValido,
} from '../../src/server/grok-oauth.ts'
import { criarAcessoGrok, credenciaisNoUrl, texto } from '../../src/server/grok-acesso.ts'
import { consultarTeste } from './teste.ts'
import { consultarFila, type Deposito, type Medidas } from './pistas.ts'
import { cofre, type Cofre } from './estado.ts'

type Chaves = { ponte: string; autenticacao: string }
const { autorizar, trocar, mcp, metadados, protegido } = criarAcessoGrok(perfilDev)
const vazio = (status: number, headers?: Record<string, string>) => new Response(null, { status, headers })
const falha = (error: string, status = 400) => Response.json({ error }, { status })

async function decidir(req: Request, chaves: Chaves, bd: Cofre) {
  const corpo = await texto(req, 'application/json')
  if (!corpo || !confere(req.headers.get('x-decisao-grok'), assinar(chaves.ponte, 'decisao:' + corpo)))
    return vazio(403)
  const d = JSON.parse(corpo)
  if (
    d?.versao !== 2 ||
    !Number.isSafeInteger(d.instante) ||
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
    d.escrita !== undefined ||
    d.teste !== undefined ||
    typeof d.desafio !== 'string' ||
    !/^[\w-]{43}$/.test(d.desafio)
  )
    return vazio(400)
  const code = await autorizar(bd, chaves.autenticacao, d)
  return Response.json({ code })
}

async function processar(
  req: Request,
  url: URL,
  chaves: Chaves,
  bd: Cofre,
  fila: Deposito | undefined,
  medir: (m: Medidas) => void,
) {
  const caminho = url.pathname
  const { ponte, autenticacao } = chaves
  if (!segredoValido(ponte)) return vazio(404)
  if (url.origin !== emissor) return vazio(404)
  // A plataforma pode acrescentar parâmetros de encaminhamento. Nunca aceitar
  // credenciais no URL. A troca usa o corpo e o MCP só aceita Bearer no cabeçalho.
  if (credenciaisNoUrl(url)) return falha('invalid_request')
  if (caminho === '/interno/consulta-teste') {
    if (req.method !== 'POST') return vazio(405, { Allow: 'POST' })
    return consultarTeste(req, ponte, process.env.BRECHAS_GROK_VISTA)
  }
  if (caminho === '/interno/fila-dev') return consultarFila(req, ponte, fila)
  if (!segredoValido(autenticacao) || autenticacao === ponte) return falha('temporarily_unavailable', 503)
  if (caminho === '/mcp/teste') return mcp(req, chaves, bd, fila, medir)
  if (caminho === '/interno/decisao' || caminho === '/oauth/token') {
    if (req.method !== 'POST') return vazio(405, { Allow: 'POST' })
    return caminho === '/oauth/token' ? trocar(req, chaves, bd) : decidir(req, chaves, bd)
  }
  if (caminho.startsWith('/mcp')) return vazio(404)
  if (req.method !== 'GET' && req.method !== 'HEAD') return vazio(405, { Allow: 'GET, HEAD' })
  if (caminho === '/.well-known/oauth-authorization-server') return Response.json(metadados)
  if (
    caminho === '/.well-known/oauth-protected-resource/mcp/teste' ||
    caminho === '/.well-known/oauth-protected-resource'
  )
    return Response.json(protegido)
  if (caminho === '/oauth/authorize') {
    const p = pedidoAutorizacao(url.searchParams)
    if (!p) return falha('invalid_request')
    return vazio(302, { Location: portal + '/oauth/authorize?' + parametrosGrok(p) })
  }
  if (caminho === '/')
    return Response.json({ service: 'Brechas.pt DEV', scope: ambitoTeste, resource: recursoTeste })
  return vazio(404)
}

export async function atender(req: Request, chaves: Chaves, bd: Cofre, fila?: Deposito) {
  const inicio = performance.now(),
    pedido = randomUUID()
  let resposta: Response, medidas: Medidas | undefined
  const url = new URL(req.url)
  try {
    resposta = await processar(req, url, chaves, bd, fila, (m) => {
      medidas = m
    })
  } catch {
    resposta = falha('temporarily_unavailable', 503)
  }
  const rota = [
    '/mcp/teste',
    '/interno/fila-dev',
    '/interno/consulta-teste',
    '/oauth/token',
    '/oauth/authorize',
    '/interno/decisao',
  ].includes(url.pathname)
    ? url.pathname
    : 'outra'
  // Apenas classificações fixas. Nunca registar o URL, state, PKCE ou credenciais.
  const oauth = rota === '/oauth/authorize' ? pedidoAutorizacao(url.searchParams) : undefined
  console.info(
    JSON.stringify({
      evento: 'mcp.grok.dev',
      pedido,
      rota,
      status: resposta.status,
      duracao_ms: Math.round(performance.now() - inicio),
      ...(rota === '/oauth/authorize' && {
        perfil: oauth ? 'fila' : 'invalido',
        com_recurso: url.searchParams.has('resource'),
      }),
      ...medidas,
    }),
  )
  resposta.headers.set('Cache-Control', 'private, no-store')
  resposta.headers.set('X-Brechas-Pedido', pedido)
  resposta.headers.set('X-Content-Type-Options', 'nosniff')
  resposta.headers.set('X-Robots-Tag', 'noindex, nofollow')
  resposta.headers.set('Referrer-Policy', 'no-referrer')
  if (rota !== '/interno/consulta-teste' || !resposta.headers.has('Content-Security-Policy'))
    resposta.headers.set(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    )
  return resposta
}

export default {
  fetch(req: Request) {
    return atender(
      req,
      {
        ponte: process.env.BRECHAS_DEV_OAUTH_LINK ?? '',
        autenticacao: process.env.BRECHAS_MCP_AUTH_KEY ?? '',
      },
      cofre,
    )
  },
}
