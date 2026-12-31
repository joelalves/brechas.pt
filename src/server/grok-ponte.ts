import { randomBytes } from 'node:crypto'
import { armazenamentoDev, dominioDev } from './ambiente.ts'
import {
  assinar,
  assinaturaConsulta,
  confere,
  emissor,
  hash,
  parametrosGrok,
  pedidoAutorizacao,
  portal,
  recurso,
  recursoPistas,
  recursoTeste,
  retorno,
  segredoValido,
} from './grok-oauth.ts'

function chave() {
  const s = process.env.BRECHAS_DEV_OAUTH_LINK
  return armazenamentoDev(process.env) && dominioDev(process.env) === portal && segredoValido(s)
    ? s
    : undefined
}

export function configuracaoOAuthDev(locals: App.Locals, url: URL) {
  if (locals.dev && !locals.semEdicao && url.origin === portal && chave())
    return { emissor, recurso, recursoPistas, recursoTeste }
}

export function prepararPedidoGrok(p: URLSearchParams) {
  const pedido = pedidoAutorizacao(p)
  const segredo = chave()
  if (!pedido || !segredo) return
  const dados = Buffer.from(parametrosGrok(pedido).toString()).toString('base64url')
  const conteudo = [Date.now() + 600_000, randomBytes(16).toString('hex'), dados].join('.')
  if (conteudo.length > 3600) return
  return conteudo + '.' + assinar(segredo, 'pedido:' + conteudo)
}

export function lerPedidoGrok(cookie?: string) {
  const segredo = chave()
  if (!cookie || !segredo || cookie.length > 3700) return
  const campos = cookie.split('.')
  const [expira, nonce, dados, mac] = campos
  if (
    campos.length !== 4 ||
    !confere(mac, assinar(segredo, 'pedido:' + [expira, nonce, dados].join('.'))) ||
    Number(expira) <= Date.now()
  )
    return
  const pedido = pedidoAutorizacao(new URLSearchParams(Buffer.from(dados, 'base64url').toString('utf8')))
  if (pedido) return { ...pedido, id: hash(cookie) }
}

// Esta credencial nunca segue para o navegador ou para o cliente OAuth.
async function enviar(
  operacao: 'autorizar' | 'revogar',
  pedido?: { cliente: string; desafio: string; escrita: boolean; teste: boolean },
) {
  const segredo = chave()
  if (!segredo) throw Error()
  const body = JSON.stringify({
    operacao,
    instante: Date.now(),
    nonce: randomBytes(16).toString('hex'),
    cliente: pedido?.cliente,
    desafio: pedido?.desafio,
    escrita: pedido?.escrita || undefined,
    teste: pedido?.teste || undefined,
  })
  const r = await fetch(emissor + '/interno/decisao', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Decisao-Grok': assinar(segredo, 'decisao:' + body) },
    body,
  })
  if (!r.ok) throw Error()
  return r
}

export async function decidirGrok(cookie: string, aceitar: boolean, opcao?: 'simular' | 'testar') {
  const pedido = lerPedidoGrok(cookie)
  if (!pedido) throw Error()
  const url = new URL(retorno)
  url.searchParams.set('state', pedido.estado)
  url.searchParams.set('iss', emissor)
  if (!aceitar) url.searchParams.set('error', 'access_denied')
  else {
    if (pedido.escolha ? opcao !== 'simular' && opcao !== 'testar' : opcao !== undefined) throw Error()
    const resposta = await enviar('autorizar', { ...pedido, teste: pedido.teste || opcao === 'testar' })
    const { code } = await resposta.json()
    if (typeof code !== 'string' || !/^[\w-]{43}\.[\w-]{43}$/.test(code)) throw Error()
    url.searchParams.set('code', code)
  }
  return url.href
}

export async function revogarOAuthGrok() {
  await enviar('revogar')
}

export function bilheteConsulta(locals: App.Locals, url: URL) {
  const segredo = chave()
  if (!locals.sessao || !segredo || !configuracaoOAuthDev(locals, url)) return
  const valor = Date.now() + '.' + randomBytes(16).toString('hex')
  return valor + '.' + assinaturaConsulta(segredo, valor)
}
