import { randomBytes, randomUUID } from 'node:crypto'
import { leerCuerpo } from '../../src/data/cuerpo.ts'
import {
  recursoTeste,
  ambitoTeste,
  assinar,
  clienteValido,
  confere,
  emissor,
  hash,
  parametrosGrok,
  pedidoAutorizacao,
  portal,
  retorno,
  segredoValido,
  unico,
} from '../../src/server/grok-oauth.ts'
import { consultarTeste } from './teste.ts'
import { receberPistas, consultarFila, type Deposito, type Medidas } from './pistas.ts'
import { cofre, type Estado, type Cofre } from './estado.ts'

type Chaves = { ponte: string; autenticacao: string }
const validade = 3600
const prazoRenovacao = 30 * 86400000
const contexto = ['mcp-v3', recursoTeste, ambitoTeste, ''].join(':')
// O registo anterior ao lançamento não ganha tempo nem permissões. Depois
// desta janela só se verifica a chave exclusiva do serviço.
const fimEmissaoV2 = Date.parse('2027-01-01T00:00:00Z')
const fimAcessoV2 = fimEmissaoV2 + validade * 1000
const fimRenovacaoV2 = fimEmissaoV2 + prazoRenovacao
const metadados = {
  issuer: emissor,
  authorization_endpoint: emissor + '/oauth/authorize',
  token_endpoint: emissor + '/oauth/token',
  token_endpoint_auth_methods_supported: ['none'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  response_types_supported: ['code'],
  code_challenge_methods_supported: ['S256'],
  scopes_supported: [ambitoTeste],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
}
const protegido = {
  resource: recursoTeste,
  authorization_servers: [emissor],
  scopes_supported: [ambitoTeste],
  bearer_methods_supported: ['header'],
  resource_name: 'Brechas.pt · Pistas DEV',
}

const vazio = (status: number, headers?: Record<string, string>) => new Response(null, { status, headers })
const falha = (error: string, status = 400) => Response.json({ error }, { status })
function desafio() {
  const resource = recursoTeste,
    scope = ambitoTeste
  const meta = emissor + '/.well-known/oauth-protected-resource' + new URL(resource).pathname
  return vazio(401, {
    'WWW-Authenticate':
      'Bearer realm="brechas-mcp-dev", resource_metadata="' + meta + '", scope="' + scope + '"',
  })
}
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
  return n + '.' + assinar(segredo, contexto + tipo + ':' + n)
}
function formato(valor: string | null, segredo: string, tipo: 'codigo' | 'acesso'): boolean {
  if (!valor || !/^[\w-]{43}\.[\w-]{43}$/.test(valor)) return false
  return confere(valor.slice(44), assinar(segredo, contexto + tipo + ':' + valor.slice(0, 43)))
}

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
  const code = emitir(chaves.autenticacao, 'codigo')
  const ok = await bd.guardar({
    tipo: 'codigo',
    resumo: hash(code),
    expira: Date.now() + 120000,
    cliente: d.cliente,
    desafio: d.desafio,
  })
  return ok ? Response.json({ code }) : vazio(503)
}
type Renovacao = NonNullable<Extract<Estado, { tipo: 'acesso' }>['renovacao']>

function vinculado(p: URLSearchParams) {
  return (
    (!p.has('resource') || p.get('resource') === recursoTeste) &&
    (!p.has('scope') || p.get('scope') === ambitoTeste)
  )
}

async function conceder(bd: Cofre, etag: string, segredo: string, familia: Omit<Renovacao, 'resumo'>) {
  const token = emitir(segredo, 'acesso')
  const duracao = Math.min(validade, Math.floor((familia.limite - Date.now()) / 1000))
  if (duracao <= 0) return falha('invalid_grant')
  const nonce = familia.familia + '.' + randomBytes(32).toString('base64url')
  const renovar = nonce + '.' + assinar(segredo, contexto + 'renovacao:' + nonce)
  const ok = await bd.guardar(
    {
      tipo: 'acesso',
      expira: Date.now() + duracao * 1000,
      resumo: hash(token),
      renovacao: { ...familia, versao: 3, resumo: hash(renovar) },
    },
    etag,
  )
  if (!ok) return falha('invalid_grant')
  return Response.json({
    token_type: 'Bearer',
    access_token: token,
    expires_in: duracao,
    scope: ambitoTeste,
    refresh_token: renovar,
  })
}

async function renovarAcesso(p: URLSearchParams, chaves: Chaves, bd: Cofre) {
  const token = p.get('refresh_token')
  if (
    !token ||
    !/^[\w-]{22}\.[\w-]{43}\.[\w-]{43}$/.test(token) ||
    p.has('code') ||
    p.has('code_verifier') ||
    !vinculado(p)
  )
    return falha('invalid_grant')
  const nonce = token.slice(0, 66)
  const assinatura = token.slice(67)
  const atualizada = confere(assinatura, assinar(chaves.autenticacao, contexto + 'renovacao:' + nonce))
  const antiga =
    !atualizada &&
    Date.now() < fimRenovacaoV2 &&
    confere(assinatura, assinar(chaves.ponte, 'renovacao-v2:' + nonce))
  if (!atualizada && !antiga) return falha('invalid_grant')
  const etag = await bd.versao()
  const atual = await bd.ler()
  const r = atual?.tipo === 'acesso' ? atual.renovacao : undefined
  if (
    !etag ||
    !r ||
    r.limite <= Date.now() ||
    p.get('client_id') !== r.cliente ||
    token.slice(0, 22) !== r.familia
  )
    return falha('invalid_grant')
  const resumo = hash(token)
  if (antiga && r.versao !== undefined) {
    // O token já migrado só permite detetar reutilização, nunca emitir outro.
    if (r.migrada && confere(resumo, r.migrada))
      await bd.guardar({ tipo: 'revogado', instante: Date.now() }, etag)
    return falha('invalid_grant')
  }
  if (antiga ? r.limite > fimRenovacaoV2 : r.versao !== 3) return falha('invalid_grant')
  if (!confere(resumo, r.resumo)) {
    // Reutilização de um token anterior desta família. Nunca revogar outra autorização.
    await bd.guardar({ tipo: 'revogado', instante: Date.now() }, etag)
    return falha('invalid_grant')
  }
  return conceder(bd, etag, chaves.autenticacao, {
    cliente: r.cliente,
    familia: r.familia,
    limite: r.limite,
    migrada: antiga ? resumo : r.migrada,
  })
}

async function trocar(req: Request, chaves: Chaves, bd: Cofre) {
  const corpo = await texto(req, 'application/x-www-form-urlencoded')
  if (!corpo) return falha('invalid_request')
  const p = new URLSearchParams(corpo)
  if (!unico(p) || p.has('client_secret') || req.headers.has('authorization')) return falha('invalid_request')
  if (!clienteValido(p.get('client_id'))) return falha('invalid_client')
  if (p.get('grant_type') === 'refresh_token') return renovarAcesso(p, chaves, bd)
  if (p.get('grant_type') !== 'authorization_code') return falha('unsupported_grant_type')
  const code = p.get('code'),
    verificador = p.get('code_verifier')
  if (
    !code ||
    !formato(code, chaves.autenticacao, 'codigo') ||
    p.has('refresh_token') ||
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
    !vinculado(p) ||
    p.get('client_id') !== registo.cliente ||
    !confere(hash(code), registo.resumo) ||
    !confere(hash(verificador), registo.desafio)
  )
    return falha('invalid_grant')
  return conceder(bd, etag, chaves.autenticacao, {
    cliente: registo.cliente,
    familia: randomBytes(16).toString('base64url'),
    limite: Date.now() + prazoRenovacao,
  })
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
  if (
    [...url.searchParams.keys()].some((k) =>
      /^(?:access_token|token|key|api_key|client_secret|code|code_verifier|authorization|refresh_token)$/i.test(
        k,
      ),
    )
  )
    return falha('invalid_request')
  if (caminho === '/interno/consulta-teste') {
    if (req.method !== 'POST') return vazio(405, { Allow: 'POST' })
    return consultarTeste(req, ponte, process.env.BRECHAS_GROK_VISTA)
  }
  if (caminho === '/interno/fila-dev') return consultarFila(req, ponte, fila)
  if (!segredoValido(autenticacao) || autenticacao === ponte) return falha('temporarily_unavailable', 503)
  if (caminho === '/mcp/teste') {
    if (req.headers.has('origin') && ![emissor, 'https://grok.com'].includes(req.headers.get('origin')!))
      return vazio(403)
    const valor = /^Bearer (.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? null
    if (!valor || req.headers.has('x-api-key')) return desafio()
    const atualizada = formato(valor, autenticacao, 'acesso')
    if (
      !atualizada &&
      (Date.now() >= fimAcessoV2 ||
        !/^[\w-]{43}\.[\w-]{43}$/.test(valor) ||
        !confere(valor.slice(44), assinar(ponte, 'fila-v2:acesso:' + valor.slice(0, 43))))
    )
      return desafio()
    const atual = await bd.ler()
    if (atual?.tipo !== 'acesso' || atual.expira <= Date.now() || !confere(hash(valor), atual.resumo))
      return desafio()
    if (!atual.renovacao) return desafio()
    if (
      atualizada
        ? atual.renovacao.versao !== 3
        : atual.renovacao.versao !== undefined ||
          atual.expira > fimAcessoV2 ||
          atual.renovacao.limite > fimRenovacaoV2
    )
      return desafio()
    if (req.method !== 'POST') return vazio(405, { Allow: 'POST' })
    // Manter o recibo da ligação de teste sem expor o identificador de renovação.
    const id = Buffer.from(assinar(ponte, 'recibo-v2:' + atual.renovacao.familia), 'base64url')
      .toString('hex')
      .slice(0, 32)
    return receberPistas(req, medir, fila, id)
  }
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
