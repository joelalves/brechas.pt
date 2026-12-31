import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

// Origens fixas. Nunca escolher o servidor ou o destino a partir de Host, state ou client_id.
export const emissor = 'https://brechas-mcp-dev.vercel.app'
export const portal = 'https://brechas-pt-git-dev-brechas.vercel.app'
export const recursoTeste = emissor + '/mcp/teste'
export const ambitoTeste = 'leads:test'
export const retorno = 'https://grok.com/connectors-oauth-exchange-code/'
export const clienteGrok = 'brechas-grok-dev'
export const clienteValido = (s: unknown): s is string =>
  s === clienteGrok || s === 'https://grok.com/oauth/mcp-client.json'
export const segredoValido = (s: unknown): s is string =>
  typeof s === 'string' && /^[a-zA-Z0-9_-]{64}$/.test(s)
export const hash = (s: string) => createHash('sha256').update(s).digest('base64url')
export const assinar = (segredo: string, texto: string) =>
  createHmac('sha256', segredo).update(texto).digest('base64url')
export function confere(valor: string | null, esperado: string) {
  return (
    !!valor &&
    /^[\w-]{43}$/.test(valor) &&
    esperado.length === 43 &&
    timingSafeEqual(Buffer.from(valor), Buffer.from(esperado))
  )
}
export function unico(p: URLSearchParams) {
  return new Set(p.keys()).size === p.size
}

export function pedidoAutorizacao(p: URLSearchParams) {
  const cliente = p.get('client_id')
  const alvo = p.get('resource')
  if (alvo !== null && alvo !== recursoTeste) return
  if (p.has('scope') ? p.get('scope') !== ambitoTeste : !alvo) return
  const desafio = p.get('code_challenge')
  const estado = p.get('state')
  if (
    !unico(p) ||
    p.get('response_type') !== 'code' ||
    !clienteValido(cliente) ||
    p.get('redirect_uri') !== retorno ||
    p.get('code_challenge_method') !== 'S256' ||
    !desafio ||
    !/^[\w-]{43}$/.test(desafio) ||
    !estado ||
    !/^[\x21-\x7e]{1,1024}$/.test(estado) ||
    p.has('request') ||
    p.has('request_uri')
  )
    return
  return { cliente, desafio, estado }
}

// Só estes campos seguem para o backoffice, mesmo que o cliente envie outros parâmetros.
export function parametrosGrok(p: NonNullable<ReturnType<typeof pedidoAutorizacao>>) {
  return new URLSearchParams({
    response_type: 'code',
    client_id: p.cliente,
    redirect_uri: retorno,
    code_challenge_method: 'S256',
    code_challenge: p.desafio,
    state: p.estado,
    scope: ambitoTeste,
    resource: recursoTeste,
  })
}

// A vista privada só aceita um pedido breve da página autenticada de DEV.
// Nunca transporta um token OAuth, o identificador do ensaio ou um caminho.
export const consultaGrok = emissor + '/interno/consulta-teste'
export function assinaturaConsulta(segredo: string, valor: string) {
  return assinar(segredo, ['vista-grok-v1', portal, consultaGrok, valor].join(':'))
}
