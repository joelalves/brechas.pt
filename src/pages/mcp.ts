import type { APIRoute } from 'astro'
import { lerRegisto } from '../server/registo-publico'
import { Indisponivel } from '../server/vercel'
import { origem } from '../data/publico'
import { leerCuerpo } from '../data/cuerpo'
import { ArgumentoInvalido, buscar, herramienta, type Catalogo } from '../data/mcp'

export const prerender = false

// Servidor MCP sin sesiones para todas las versiones del protocolo. Desde la 2026-07-28, cada petición
// declara su versión en `_meta` y la repite en las cabeceras. En las anteriores se acuerda con `initialize`.
const actual = '2026-07-28'
const anteriores = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const servidor = { name: 'brechas-pt', title: 'brechas.pt', version: '1.1.0' }
const capacidades = { tools: {} }
const campo = (nombre: string) => 'io.modelcontextprotocol/' + nombre
const completoActual = { resultType: 'complete', _meta: { [campo('serverInfo')]: servidor } }
const cacheableActual = { ...completoActual, ttlMs: 3_600_000, cacheScope: 'public' }
const descubrirActual = { ...cacheableActual, supportedVersions: [actual], capabilities: capacidades }
const listaActual = { ...cacheableActual, tools: [herramienta] }
const listaAnterior = { tools: [herramienta] }
const maxBytesCuerpo = 65_536
const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

/** Error del protocolo, con su código JSON-RPC y su estado HTTP. */
class Fallo extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly status = 200,
    readonly data?: object,
  ) {
    super(message)
  }
}

type Objeto = Record<string, unknown>
const esObjeto = (dato: unknown): dato is Objeto =>
  dato !== null && typeof dato === 'object' && !Array.isArray(dato)

async function llamar(params: Objeto, site: Catalogo) {
  if (params?.name !== herramienta.name) throw new Fallo(-32602, 'Unknown tool')
  const { arguments: argumentos = {} } = params
  if (!esObjeto(argumentos)) throw new Fallo(-32602, 'arguments must be an object')
  // Los errores se devuelven como resultado: el modelo lee el motivo y puede corregir la búsqueda.
  const error = (text: string) => ({ isError: true, content: [{ type: 'text', text }] })
  try {
    const datos = await buscar(argumentos, site)
    return { structuredContent: datos, content: [{ type: 'text', text: JSON.stringify(datos) }] }
  } catch (motivo) {
    if (motivo instanceof Indisponivel) throw motivo
    if (motivo instanceof ArgumentoInvalido) return error(motivo.message)
    return error('The register is not available right now. Try again later.')
  }
}

const decodificador = new TextDecoder('utf-8', { fatal: true })

/** Valor de una cabecera. Los que no caben en ASCII llegan como =?base64?…?= */
function cabecera(request: Request, nombre: string) {
  const valor = request.headers.get(nombre)
  const base64 = valor?.match(/^=\?base64\?(.*)\?=$/)?.[1]
  if (base64 === undefined) return valor
  try {
    return decodificador.decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))
  } catch {
    return null
  }
}

async function responderActual(method: string, params: Objeto, request: Request, site: Catalogo) {
  const meta = esObjeto(params._meta) ? params._meta : {}
  const version = meta[campo('protocolVersion')]
  const cliente = meta[campo('clientCapabilities')]
  const coincide = (nombre: string, valor: unknown) => {
    if (cabecera(request, nombre) !== valor)
      throw new Fallo(-32020, `Header mismatch: ${nombre} must match the request body`, 400)
  }
  if (typeof version !== 'string')
    throw new Fallo(-32602, `Missing _meta field: ${campo('protocolVersion')}`, 400)
  coincide('MCP-Protocol-Version', version)
  if (version !== actual)
    throw new Fallo(-32022, 'Unsupported protocol version', 400, {
      supported: [actual],
      requested: version,
    })
  if (!esObjeto(cliente)) throw new Fallo(-32602, `Missing _meta field: ${campo('clientCapabilities')}`, 400)
  coincide('Mcp-Method', method)
  if (method === 'tools/call') coincide('Mcp-Name', params.name ?? null)

  if (method === 'server/discover') return descubrirActual
  if (method === 'tools/list') return listaActual
  if (method === 'tools/call') return { ...completoActual, ...(await llamar(params, site)) }
  throw new Fallo(-32601, 'Method not found', 404)
}

async function responderAnterior(method: string, params: Objeto, request: Request, site: Catalogo) {
  if (method === 'initialize') {
    const pedida = params?.protocolVersion
    return {
      protocolVersion: typeof pedida === 'string' && anteriores.includes(pedida) ? pedida : anteriores[0],
      capabilities: capacidades,
      serverInfo: servidor,
    }
  }
  const version = request.headers.get('mcp-protocol-version')
  if (version && !anteriores.includes(version))
    throw new Fallo(
      -32600,
      `Unsupported protocol version. Supported: ${[actual, ...anteriores].join(', ')}`,
      400,
    )
  if (method === 'ping') return {}
  if (method === 'tools/list') return listaAnterior
  if (method === 'tools/call') return llamar(params, site)
  throw new Fallo(-32601, 'Method not found')
}

/** Respuesta a un mensaje, o undefined si es una notificación o una respuesta, que no la esperan. */
async function atender(mensaje: unknown, request: Request, site: Catalogo) {
  const { jsonrpc, id, method, params = {}, result: resultado, error } = esObjeto(mensaje) ? mensaje : {}
  const conId = typeof id === 'string' || Number.isFinite(id)
  try {
    const esRespuesta = resultado !== undefined || error !== undefined
    if (jsonrpc === '2.0' && esRespuesta && method === undefined) return
    if (jsonrpc !== '2.0' || typeof method !== 'string' || esRespuesta)
      throw new Fallo(-32600, 'Invalid JSON-RPC message', 400)
    if (id === undefined) return
    if (!conId) throw new Fallo(-32600, 'Invalid request id', 400)
    if (!esObjeto(params)) throw new Fallo(-32602, 'params must be an object', 400)
    const declara = esObjeto(params._meta) && params._meta[campo('protocolVersion')] !== undefined
    const usaActual = request.headers.get('mcp-protocol-version') === actual && method !== 'initialize'
    const responder = declara || usaActual ? responderActual : responderAnterior
    const result = await responder(method, params, request, site)
    return { status: 200, cuerpo: { jsonrpc: '2.0', id, result } }
  } catch (motivo) {
    if (!(motivo instanceof Fallo)) throw motivo
    const { status, code, message, data } = motivo
    return { status, cuerpo: { jsonrpc: '2.0', id: conId ? id : null, error: { code, message, data } } }
  }
}

export const ALL: APIRoute = async ({ request, locals, url }) => {
  // As pesquisas válidas do mesmo lote consultam a mesma versão do registo.
  let leitura: ReturnType<Catalogo['fichas']> | undefined
  const site: Catalogo = {
    base: origem(url),
    fichas: () => (leitura ??= lerRegisto(locals).then((r) => r.publicacoes)),
  }
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== site.base) return new Response(null, { status: 403 })

  // Quien abre la dirección en el navegador llega a las instrucciones. Los asistentes no piden HTML.
  if (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'))
    return new Response(null, { status: 303, headers: { ...headers, Location: '/conectar' } })
  if (request.method !== 'POST')
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST, OPTIONS' } })
  const rechazar = (status: number, code: number, message: string) =>
    Response.json({ jsonrpc: '2.0', id: null, error: { code, message } }, { status, headers })
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json')
    return rechazar(415, -32600, 'Expected application/json')
  if (Number(request.headers.get('content-length')) > maxBytesCuerpo)
    return rechazar(413, -32600, 'Request too large')
  let mensaje
  try {
    const bytes = await leerCuerpo(request, maxBytesCuerpo)
    if (!bytes) return rechazar(413, -32600, 'Request too large')
    mensaje = JSON.parse(decodificador.decode(bytes))
  } catch {
    return rechazar(400, -32700, 'Invalid JSON')
  }

  if (Array.isArray(mensaje)) {
    // Los lotes solo existen hasta la versión 2025-03-26, que aún no enviaba la cabecera.
    const version = request.headers.get('mcp-protocol-version')
    if ((version && version > '2025-03-26') || !mensaje.length || mensaje.length > 10)
      return rechazar(400, -32600, 'Send a single message per request')
    const resultados = await Promise.all(mensaje.map((uno) => atender(uno, request, site)))
    const respuestas = resultados.flatMap((respuesta) => (respuesta ? [respuesta.cuerpo] : []))
    return respuestas.length
      ? Response.json(respuestas, { headers })
      : new Response(null, { status: 202, headers })
  }
  const respuesta = await atender(mensaje, request, site)
  return respuesta
    ? Response.json(respuesta.cuerpo, { status: respuesta.status, headers })
    : new Response(null, { status: 202, headers })
}
