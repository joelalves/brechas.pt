import { randomBytes, randomUUID } from 'node:crypto'
import { leerCuerpo } from '../../src/data/cuerpo.ts'
import { simularMcpGrok } from '../../src/server/grok-simulacao.ts'
import {
  ambito,
  ambitosGrok,
  lerAmbitosGrok,
  ambitoPistas,
  recursoPistas,
  destinoGrok,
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
  recurso,
  retorno,
  segredoValido,
  unico,
} from '../../src/server/grok-oauth.ts'
import { consultarTeste, testarPistas, vistaPronta } from './teste.ts'
import { receberPistas, enviarPistas, type Medidas } from './pistas.ts'
import { cofre, type Estado, type Cofre } from './estado.ts'

const validade = 3600
const metadados = {
  issuer: emissor,
  authorization_endpoint: emissor + '/oauth/authorize',
  token_endpoint: emissor + '/oauth/token',
  token_endpoint_auth_methods_supported: ['none'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  response_types_supported: ['code'],
  code_challenge_methods_supported: ['S256'],
  scopes_supported: ambitosGrok,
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
function desafio(escrita: boolean, teste: boolean) {
  const { resource, scope } = destinoGrok(escrita, teste)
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
    (d.escrita !== undefined && d.escrita !== true) ||
    (d.teste !== undefined && d.teste !== true) ||
    (d.teste && d.escrita) ||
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
    escrita: d.escrita === true,
    teste: d.teste === true,
  })
  return ok ? Response.json({ code }) : vazio(503)
}
type Renovacao = NonNullable<Extract<Estado, { tipo: 'acesso' }>['renovacao']>

function vinculado(p: URLSearchParams, escrita: boolean, teste = false) {
  const destino = destinoGrok(escrita, teste)
  if (p.has('resource') && p.get('resource') !== destino.resource) return false
  if (!p.has('scope')) return true
  // O código só pode conceder o âmbito escolhido, mesmo que o cliente
  // repita a lista da descoberta. A renovação continua estritamente vinculada.
  if (p.get('grant_type') === 'refresh_token') return p.get('scope') === destino.scope
  return lerAmbitosGrok(p)?.includes(destino.scope) === true
}

// Os tokens de simulação nunca recebem renovação ou acesso ao recurso da fila.
// O identificador da família é aleatório. Só persistimos o resumo do último token.
async function conceder(
  bd: Cofre,
  etag: string,
  segredo: string,
  familia?: Omit<Renovacao, 'resumo'>,
  teste = false,
) {
  const destino = destinoGrok(!!familia, teste)
  const token = emitir(segredo, 'acesso')
  const duracao = familia ? Math.min(validade, Math.floor((familia.limite - Date.now()) / 1000)) : validade
  if (duracao <= 0) return falha('invalid_grant')
  const nonce = familia && familia.familia + '.' + randomBytes(32).toString('base64url')
  const renovar = nonce && nonce + '.' + assinar(segredo, 'renovacao:' + nonce)
  const ok = await bd.guardar(
    {
      tipo: 'acesso',
      expira: Date.now() + duracao * 1000,
      resumo: hash(token),
      ensaio: teste ? randomBytes(16).toString('hex') : undefined,
      renovacao: familia && renovar ? { ...familia, resumo: hash(renovar) } : undefined,
    },
    etag,
  )
  if (!ok) return falha('invalid_grant')
  return Response.json({
    token_type: 'Bearer',
    access_token: token,
    expires_in: duracao,
    scope: destino.scope,
    refresh_token: renovar,
  })
}

async function renovarAcesso(p: URLSearchParams, segredo: string, bd: Cofre) {
  const token = p.get('refresh_token')
  if (
    !token ||
    !/^[\w-]{22}\.[\w-]{43}\.[\w-]{43}$/.test(token) ||
    !confere(token.slice(67), assinar(segredo, 'renovacao:' + token.slice(0, 66))) ||
    p.has('code') ||
    p.has('code_verifier') ||
    !vinculado(p, true)
  )
    return falha('invalid_grant')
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
  if (!confere(hash(token), r.resumo)) {
    // Reutilização de um token anterior desta família. Nunca revogar outra autorização.
    await bd.guardar({ tipo: 'revogado', instante: Date.now() }, etag)
    return falha('invalid_grant')
  }
  return conceder(bd, etag, segredo, { cliente: r.cliente, familia: r.familia, limite: r.limite })
}

async function trocar(req: Request, segredo: string, bd: Cofre) {
  const corpo = await texto(req, 'application/x-www-form-urlencoded')
  if (!corpo) return falha('invalid_request')
  const p = new URLSearchParams(corpo)
  if (!unico(p) || p.has('client_secret') || req.headers.has('authorization')) return falha('invalid_request')
  if (!clienteValido(p.get('client_id'))) return falha('invalid_client')
  if (p.get('grant_type') === 'refresh_token') return renovarAcesso(p, segredo, bd)
  if (p.get('grant_type') !== 'authorization_code') return falha('unsupported_grant_type')
  const code = p.get('code'),
    verificador = p.get('code_verifier')
  if (
    !formato(code, segredo, 'codigo') ||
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
    !vinculado(p, registo.escrita === true, registo.teste === true) ||
    p.get('client_id') !== registo.cliente ||
    !confere(hash(code), registo.resumo) ||
    !confere(hash(verificador), registo.desafio)
  )
    return falha('invalid_grant')
  return conceder(
    bd,
    etag,
    segredo,
    registo.escrita === true
      ? {
          cliente: registo.cliente,
          familia: randomBytes(16).toString('base64url'),
          limite: Date.now() + 30 * 86400000,
        }
      : undefined,
    registo.teste === true,
  )
}

async function processar(req: Request, url: URL, segredo: string, bd: Cofre, medir: (m: Medidas) => void) {
  const caminho = url.pathname
  if (!segredoValido(segredo)) return vazio(404)
  // Diagnósticos sem argumentos ou dados na resposta, apenas no domínio protegido.
  if (
    (caminho === '/interno/prontidao' || caminho === '/interno/prontidao-teste') &&
    req.method === 'GET' &&
    process.env.VERCEL_URL &&
    url.origin === 'https://' + process.env.VERCEL_URL &&
    url.origin !== emissor
  ) {
    if (caminho === '/interno/prontidao-teste')
      return vazio((await vistaPronta(process.env.BRECHAS_GROK_VISTA)) ? 204 : 503)
    return vazio((await enviarPistas(segredo)) === 'pronta' ? 204 : 503)
  }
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
    return consultarTeste(req, segredo, process.env.BRECHAS_GROK_VISTA)
  }
  const escrita = caminho === '/mcp/pistas'
  const teste = caminho === '/mcp/teste'
  if (caminho === '/mcp' || escrita || teste) {
    if (req.headers.has('origin') && ![emissor, 'https://grok.com'].includes(req.headers.get('origin')!))
      return vazio(403)
    const valor = /^Bearer (.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? null
    if (!formato(valor, segredo, 'acesso') || req.headers.has('x-api-key')) return desafio(escrita, teste)
    const atual = await bd.ler()
    if (atual?.tipo !== 'acesso' || atual.expira <= Date.now() || !confere(hash(valor), atual.resumo))
      return desafio(escrita, teste)
    if (!!atual.renovacao !== escrita || !!atual.ensaio !== teste) return desafio(escrita, teste)
    if (req.method !== 'POST') return vazio(405, { Allow: 'POST' })
    if (teste && atual.ensaio) return testarPistas(req, atual.ensaio, medir)
    if (escrita) return receberPistas(req, segredo, medir)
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
  if (caminho === '/.well-known/oauth-protected-resource/mcp/pistas')
    return Response.json({
      ...protegido,
      resource: recursoPistas,
      scopes_supported: [ambitoPistas],
      resource_name: 'Brechas.pt · Pistas DEV',
    })
  if (caminho === '/.well-known/oauth-protected-resource/mcp/teste')
    return Response.json({
      ...protegido,
      resource: recursoTeste,
      scopes_supported: [ambitoTeste],
      resource_name: 'Brechas.pt · Teste isolado',
    })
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
  const rota = [
    '/mcp',
    '/mcp/pistas',
    '/mcp/teste',
    '/interno/prontidao',
    '/interno/prontidao-teste',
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
        perfil: !oauth
          ? 'invalido'
          : oauth.escolha
            ? 'escolha'
            : oauth.teste
              ? 'teste'
              : oauth.escrita
                ? 'fila'
                : 'simulacao',
        ambitos: lerAmbitosGrok(url.searchParams)?.length ?? 'invalidos',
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
    return atender(req, process.env.BRECHAS_DEV_OAUTH_LINK ?? '', cofre)
  },
}
