import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

// Origens fixas. Nunca escolher o servidor ou o destino a partir de Host, state ou client_id.
export const emissor = 'https://brechas-mcp-dev.vercel.app'
export const portal = 'https://brechas-pt-git-dev-brechas.vercel.app'
export const recurso = emissor + '/mcp'
export const recursoPistas = recurso + '/pistas'
export const ambitoPistas = 'leads:submit'
export const recursoTeste = recurso + '/teste'
export const ambitoTeste = 'leads:test'
export const retorno = 'https://grok.com/connectors-oauth-exchange-code/'
export const clienteGrok = 'brechas-grok-dev'
export const ambito = 'leads:simulate'
export function destinoGrok(escrita: boolean, teste = false) {
  if (escrita && teste) throw Error('Permissões incompatíveis')
  if (teste) return { resource: recursoTeste, scope: ambitoTeste }
  if (escrita) return { resource: recursoPistas, scope: ambitoPistas }
  return { resource: recurso, scope: ambito }
}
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

// A descoberta do emissor pode levar o cliente a reenviar a lista inteira.
// A lista limita a escolha. A concessão final tem sempre um único âmbito.
export const ambitosGrok = [ambito, ambitoPistas, ambitoTeste] as const
export function lerAmbitosGrok(p: URLSearchParams) {
  const valor = p.get('scope')
  if (valor === null) return []
  const pedidos = valor.split(' ')
  if (
    pedidos.length > ambitosGrok.length ||
    new Set(pedidos).size !== pedidos.length ||
    pedidos.some((s) => !ambitosGrok.some((a) => a === s))
  )
    return
  return pedidos
}

export function pedidoAutorizacao(p: URLSearchParams) {
  const cliente = p.get('client_id')
  const alvo = p.get('resource')
  const pedidos = lerAmbitosGrok(p)
  if (!pedidos) return
  // Um recurso explícito fixa o destino. Sem recurso, uma lista nunca
  // concede acesso à fila. A escolha entre simular e testar exige consentimento.
  const escolha = alvo === null && pedidos.includes(ambito) && pedidos.includes(ambitoTeste)
  const escrita =
    alvo === recursoPistas || (alvo === null && pedidos.length === 1 && pedidos[0] === ambitoPistas)
  const teste = alvo === recursoTeste || (alvo === null && !escolha && pedidos.includes(ambitoTeste))
  const destino = destinoGrok(escrita, teste)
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
    (alvo !== null && alvo !== destino.resource) ||
    (pedidos.length > 0 && !pedidos.includes(destino.scope)) ||
    p.has('request') ||
    p.has('request_uri')
  )
    return
  return { cliente, desafio, estado, escrita, teste, escolha }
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
    ...(p.escolha ? { scope: ambito + ' ' + ambitoTeste } : destinoGrok(p.escrita, p.teste)),
  })
}

// A vista privada só aceita um pedido breve da página autenticada de DEV.
// Nunca transporta um token OAuth, o identificador do ensaio ou um caminho.
export const consultaGrok = emissor + '/interno/consulta-teste'
export function assinaturaConsulta(segredo: string, valor: string) {
  return assinar(segredo, ['vista-grok-v1', portal, consultaGrok, valor].join(':'))
}
