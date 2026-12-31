import type { Resultado } from './fontes.ts'
import { urlSeguimento } from './seguimentos.ts'

export type Falha =
  | 'rede'
  | 'pausa_429'
  | 'dns'
  | 'tls'
  | 'ligacao_recusada'
  | 'ligacao_interrompida'
  | 'tempo_limite'
  | 'tamanho'
  | 'formato'
  | `http_${number}`
export class FalhaResposta extends Error {
  motivo: Falha
  constructor(motivo: Falha) {
    super(motivo)
    this.motivo = motivo
  }
}

type Destino = { url: string; max: number; signal: AbortSignal; etag?: string }
type Operacao = 'indice' | 'artigo' | 'seguimento'
export type Ligacao = {
  inicio: string
  dominio: string
  operacao: Operacao
  status: number | null
  resposta_ms: number | null
  duracao_ms: number
  estado: 'ok' | 'inalterada' | 'falha'
  entradas?: number
  motivo?: Falha
  aguardarMs?: number
}
export type Movimento = Ligacao | { dominio: string; estado: 'cache' | 'adiada' }

// Só devolve categorias conhecidas. A mensagem original pode conter URLs ou credenciais.
function motivo(erro: unknown, leu: boolean): Falha {
  if (erro instanceof FalhaResposta) return erro.motivo
  if (leu) return 'formato'
  if (erro instanceof Error && ['TimeoutError', 'AbortError'].includes(erro.name)) return 'tempo_limite'
  const e = erro as { code?: unknown; cause?: { code?: unknown } } | null
  const code = e?.cause?.code ?? e?.code
  if (typeof code !== 'string') return 'rede'
  if (['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL'].includes(code)) return 'dns'
  if (
    /^(?:ERR_TLS_|ERR_SSL_|CERT_|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_|UNABLE_TO_GET_ISSUER_)/.test(
      code,
    )
  )
    return 'tls'
  if (code === 'ECONNREFUSED') return 'ligacao_recusada'
  if (['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET'].includes(code)) return 'ligacao_interrompida'
  if (
    ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'].includes(code)
  )
    return 'tempo_limite'
  return 'rede'
}

// Apenas o intervalo numérico pode chegar aos registos, nunca o cabeçalho original.
function espera(valor: string | null) {
  if (!valor) return
  const ms = /^\d+$/.test(valor) ? Number(valor) * 1000 : Date.parse(valor) - Date.now()
  if (Number.isSafeInteger(ms) && ms > 0) return ms
}

async function descarregar(
  { url, max, signal, etag }: Destino,
  cabecalhos: (status: number, aguardarMs?: number) => void,
) {
  const resposta = await fetch(url, {
    headers: {
      'User-Agent': 'BrechasPT/1.0 (+https://brechas-pt.vercel.app/criterios)',
      ...(etag ? { 'If-None-Match': etag } : {}),
    },
    signal,
    // Observar o código 3xx sem seguir nem registar o destino.
    redirect: 'manual',
    cache: 'no-store',
  })
  cabecalhos(
    resposta.status,
    resposta.status === 429 ? espera(resposta.headers.get('retry-after')) : undefined,
  )
  if (etag && resposta.status === 304) return null
  if (!resposta.ok) {
    await resposta.body?.cancel()
    throw new FalhaResposta(`http_${resposta.status}`)
  }
  const formato = resposta.headers.get('content-type')?.split(';')[0]
  if (formato && !/^(?:text\/(?:html|plain|xml)|application\/(?:[a-z0-9.+-]*xml|json))$/i.test(formato)) {
    await resposta.body?.cancel()
    throw new FalhaResposta('formato')
  }
  const dados = await lerBytes(resposta, max)
  const tag = resposta.headers.get('etag')
  return { texto: dados.toString('utf8'), etag: tag && tag.length < 250 ? tag : undefined }
}

export async function lerBytes(resposta: Response, max: number) {
  if (!resposta.body || Number(resposta.headers.get('content-length')) > max) {
    await resposta.body?.cancel()
    throw new FalhaResposta(!resposta.body ? 'formato' : 'tamanho')
  }
  const leitor = resposta.body.getReader()
  const blocos: Uint8Array[] = []
  let bytes = 0
  while (true) {
    const { value, done } = await leitor.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > max) {
      await leitor.cancel()
      throw new FalhaResposta('tamanho')
    }
    blocos.push(value)
  }
  return Buffer.concat(blocos)
}

// O cronómetro inclui a descarga e a análise. A receção dos cabeçalhos é medida à parte.
// Cada tentativa tem um objeto próprio, mesmo com pedidos simultâneos para o mesmo domínio.
export async function consultar(
  r: Resultado,
  operacao: Operacao,
  destino: Destino,
  analisar: (corpo: Awaited<ReturnType<typeof descarregar>>) => void,
) {
  const inicio = performance.now()
  const decorrido = () => Math.round(performance.now() - inicio)
  const ligacao: Ligacao = {
    inicio: new Date().toISOString(),
    dominio: new URL(destino.url).hostname,
    operacao,
    status: null,
    resposta_ms: null,
    duracao_ms: 0,
    estado: 'falha',
  }
  let leu = false
  try {
    const alvo = operacao === 'seguimento' ? { ...destino, url: urlSeguimento(destino.url) } : destino
    const corpo = await descarregar(alvo, (status, aguardarMs) => {
      if (aguardarMs) ligacao.aguardarMs = aguardarMs
      ligacao.status = status
      ligacao.resposta_ms = decorrido()
    })
    leu = true
    analisar(corpo)
    ligacao.estado = corpo ? 'ok' : 'inalterada'
  } catch (e) {
    ligacao.motivo = motivo(e, leu)
    if (operacao === 'indice') {
      r.falhou = true
      r.falha = ligacao.motivo
    } else r.incompletas = (r.incompletas ?? 0) + 1
  } finally {
    ligacao.duracao_ms = decorrido()
    ;(r.movimentos ??= []).push(ligacao)
  }
}

export function semPedido(r: Resultado, url: string, estado: 'cache' | 'adiada') {
  ;(r.movimentos ??= []).push({ dominio: new URL(url).hostname, estado })
  if (estado === 'adiada') r.incompletas = (r.incompletas ?? 0) + 1
}

type Alteracoes = {
  publicadas: number
  atualizadas: number
  repetidas: number
  pendentes: number
  pistas: number
}
export interface Dominio {
  dominio: string
  fontes: string[]
  estado: 'ok' | 'inalterado' | 'parcial' | 'falha' | 'cache' | 'adiado'
  pedidos: number
  falhas: number
  duracao_ms: number
  http: Record<string, number>
  motivos: Record<string, number>
  cache: number
  adiados: number
  alteracoes: Alteracoes
}

// Páginas das entidades não são mais um canal quando todas ficaram em cache ou foram adiadas.
export function fonteConsultada(r: Resultado) {
  return r.id !== 'entidade' || r.movimentos?.some((m) => 'operacao' in m)
}

export function porDominio(resultados: Resultado[]) {
  const mapa = new Map<string, Dominio>()
  for (const r of resultados) {
    for (const m of r.movimentos ?? []) {
      let d = mapa.get(m.dominio)
      if (!d) {
        d = {
          dominio: m.dominio,
          fontes: [],
          estado: 'ok',
          pedidos: 0,
          falhas: 0,
          duracao_ms: 0,
          http: {},
          motivos: {},
          cache: 0,
          adiados: 0,
          alteracoes: { publicadas: 0, atualizadas: 0, repetidas: 0, pendentes: 0, pistas: 0 },
        }
        mapa.set(m.dominio, d)
      }
      if (r.id && !d.fontes.includes(r.id)) d.fontes.push(r.id)
      if (!('operacao' in m)) {
        if (m.estado === 'cache') d.cache++
        else d.adiados++
        continue
      }
      d.pedidos++
      d.duracao_ms += m.duracao_ms
      if (m.status !== null) d.http[m.status] = (d.http[m.status] ?? 0) + 1
      if (m.motivo) {
        d.falhas++
        d.motivos[m.motivo] = (d.motivos[m.motivo] ?? 0) + 1
      }
    }
  }
  for (const d of mapa.values()) {
    if (!d.pedidos) d.estado = d.adiados ? 'adiado' : 'cache'
    else if (d.falhas === d.pedidos) d.estado = 'falha'
    else if (d.falhas) d.estado = 'parcial'
    else if (d.http[304] === d.pedidos) d.estado = 'inalterado'
  }
  return mapa
}

// Uma ficha conta uma vez por domínio que contribuiu com provas, mesmo com vários artigos.
export function contar(mapa: Map<string, Dominio>, campo: keyof Alteracoes, urls: string[]) {
  const dominios = new Set(urls.filter((u) => URL.canParse(u)).map((u) => new URL(u).hostname))
  for (const host of dominios) {
    const d = mapa.get(host)
    if (d) d.alteracoes[campo]++
  }
}
