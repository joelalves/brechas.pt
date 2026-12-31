import { randomBytes } from 'node:crypto'
import { leerCuerpo } from '../data/cuerpo.ts'
import {
  assinar,
  clienteValido,
  confere,
  hash,
  retorno,
  segredoValido,
  unico,
  perfilDev,
  type PerfilGrok,
} from './grok-oauth.ts'
import type { Estado, Cofre } from './grok-cofre.ts'
import { receberPistas, type Deposito, type Medidas } from './grok-diario.ts'

type Chaves = { autenticacao: string; ponte?: string }

export async function texto(req: Request, tipo: string) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== tipo) return
  const corpo = await leerCuerpo(req, 8192)
  if (!corpo) return
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(corpo)
  } catch {
    return
  }
}

// A origem, o recurso e o âmbito pertencem ao ambiente que criou o serviço.
// A chave antiga só pode verificar o período de transição do serviço de DEV.
export function criarAcessoGrok(perfil: PerfilGrok) {
  const { emissor, recurso, ambito } = perfil
  const dev = perfil === perfilDev
  const validade = 3600
  const prazoRenovacao = 30 * 86400000
  const contexto = ['mcp-v3', recurso, ambito, ''].join(':')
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
    scopes_supported: [ambito],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  }
  const protegido = {
    resource: recurso,
    authorization_servers: [emissor],
    scopes_supported: [ambito],
    bearer_methods_supported: ['header'],
    resource_name: dev ? 'Brechas.pt · Pistas DEV' : 'Brechas.pt · Pistas',
  }

  const vazio = (status: number, headers?: Record<string, string>) => new Response(null, { status, headers })
  const falha = (error: string, status = 400) => Response.json({ error }, { status })
  function desafio() {
    const resource = recurso,
      scope = ambito
    const meta = emissor + '/.well-known/oauth-protected-resource' + new URL(resource).pathname
    return vazio(401, {
      'WWW-Authenticate':
        'Bearer realm="' +
        (dev ? 'brechas-mcp-dev' : 'brechas-pt-grok') +
        '", resource_metadata="' +
        meta +
        '", scope="' +
        scope +
        '"',
    })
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

  async function autorizar(bd: Cofre, segredo: string, pedido: { cliente: string; desafio: string }) {
    if (
      !segredoValido(segredo) ||
      !clienteValido(pedido.cliente, perfil) ||
      !/^[\w-]{43}$/.test(pedido.desafio)
    )
      throw Error()
    const code = emitir(segredo, 'codigo')
    const ok = await bd.guardar({
      tipo: 'codigo',
      resumo: hash(code),
      expira: Date.now() + 120000,
      cliente: pedido.cliente,
      desafio: pedido.desafio,
    })
    if (!ok) throw Error()
    return code
  }
  type Renovacao = NonNullable<Extract<Estado, { tipo: 'acesso' }>['renovacao']>

  function vinculado(p: URLSearchParams) {
    return (
      (!p.has('resource') || p.get('resource') === recurso) && (!p.has('scope') || p.get('scope') === ambito)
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
      scope: ambito,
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
      dev &&
      !!chaves.ponte &&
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
    if (!unico(p) || p.has('client_secret') || req.headers.has('authorization'))
      return falha('invalid_request')
    if (!clienteValido(p.get('client_id'), perfil)) return falha('invalid_client')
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

  async function mcp(
    req: Request,
    chaves: Chaves,
    bd: Cofre,
    fila: Deposito | undefined,
    medir: (m: Medidas) => void,
  ) {
    const { ponte, autenticacao } = chaves
    if (req.headers.has('origin') && ![emissor, 'https://grok.com'].includes(req.headers.get('origin')!))
      return vazio(403)
    const valor = /^Bearer (.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? null
    if (!valor || req.headers.has('x-api-key')) return desafio()
    const atualizada = formato(valor, autenticacao, 'acesso')
    if (
      !atualizada &&
      (!dev ||
        !ponte ||
        Date.now() >= fimAcessoV2 ||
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
    if (!dev) return receberPistas(req, medir, fila, undefined, true)
    if (!ponte) return vazio(503)
    // Manter o recibo da ligação de teste sem expor o identificador de renovação.
    const id = Buffer.from(assinar(ponte, 'recibo-v2:' + atual.renovacao.familia), 'base64url')
      .toString('hex')
      .slice(0, 32)
    return receberPistas(req, medir, fila, id)
  }

  return { autorizar, trocar, mcp, metadados, protegido }
}

export function credenciaisNoUrl(url: URL) {
  return [...url.searchParams.keys()].some((k) =>
    /^(?:access_token|token|key|api_key|client_secret|code|code_verifier|authorization|refresh_token)$/i.test(
      k,
    ),
  )
}
