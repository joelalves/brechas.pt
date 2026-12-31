import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob'
import { createHash } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import { armazenamentoDev, emDev, dominioDev } from './ambiente.ts'
import { atualizarArquivo } from './recolha.ts'
import { abrir, indexarPainel, type Base } from './db.ts'
import { LIMITE_BLOB } from './limite-blob.ts'
import type { LogPedido } from './logs.ts'
import { criar, publicadas } from './editorial.ts'
import { associarMarcas } from './marcas.ts'
import { sincronizarEditor } from './auth.ts'
import { identificador, type Publicacao } from '../data/registro.ts'
import { amostra } from '../../scripts/amostra.ts'

function destino() {
  const dev = armazenamentoDev(process.env)
  if (dev) return { ficheiro: dev.ficheiro, opcoes: { storeId: dev.storeId } }
  if (process.env.VERCEL_ENV !== 'production') throw new Indisponivel()
  return { ficheiro: 'brechas-pt/registo-v1.sqlite', opcoes: {} }
}
function verificarTamanho(tamanho: number, log?: LogPedido) {
  if (tamanho > LIMITE_BLOB) {
    log?.blob('limite', tamanho)
    throw new Indisponivel()
  }
}
export class Conflito extends Error {}
export class Indisponivel extends Error {}

export function segredoEditorial(env: NodeJS.ProcessEnv) {
  return (
    (emDev(env)
      ? env.BRECHAS_DEV_ADMIN_PASSWORD
      : env.VERCEL_ENV === 'production'
        ? env.BRECHAS_ADMIN_PASSWORD
        : '') ?? ''
  )
}
export function configuracao(env: NodeJS.ProcessEnv) {
  const producao = env.VERCEL_ENV === 'production'
  const dominio = env.VERCEL_PROJECT_PRODUCTION_URL
  const origem = emDev(env) ? dominioDev(env) : env.BRECHAS_ORIGIN || (dominio ? 'https://' + dominio : '')
  const persistente =
    !!armazenamentoDev(env) || (producao && !!(env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN))
  const segredo = segredoEditorial(env)
  const editar =
    persistente && origem.startsWith('https://') && segredo.trim().length >= 15 && segredo.length <= 256
  return { origem, persistente, editar }
}

export const exemplos: Publicacao[] = amostra.map((f) => ({
  ...f,
  id: identificador(f.entidade) + '-' + f.data,
  publicada: f.data,
}))

// Uma única entrada por instância. Só guarda a projeção pública, nunca a base ou a credencial.
type CachePublica = {
  chave: string
  versao?: { etag: string; tamanho: number; fichas: Publicacao[] }
  ativa?: Promise<Publicacao[]>
  lote?: Promise<Publicacao[] | undefined>
}
let cache: CachePublica | undefined
function chavePublica() {
  const { ficheiro, opcoes } = destino()
  const token = process.env.BLOB_READ_WRITE_TOKEN
  return JSON.stringify([
    process.env.VERCEL_ENV,
    opcoes.storeId ?? process.env.BLOB_STORE_ID,
    ficheiro,
    token && createHash('sha256').update(token).digest('hex'),
  ])
}

async function obter(log?: LogPedido, etag?: string) {
  const { ficheiro, opcoes } = destino()
  const item = await get(ficheiro, { ...opcoes, access: 'private', useCache: false, ifNoneMatch: etag })
  if (!item && emDev(process.env)) throw new Indisponivel()
  if (!item || item.statusCode === 304) return item
  if (!item.blob.etag) throw new Indisponivel()
  verificarTamanho(item.blob.size ?? 0, log)
  const dados = new Uint8Array(await new Response(item.stream).arrayBuffer())
  if (!dados.length) throw new Indisponivel()
  verificarTamanho(dados.byteLength, log)
  log?.blob('leitura', dados.byteLength)
  return { statusCode: 200 as const, etag: item.blob.etag, dados }
}

async function lerVersao(estado: CachePublica, log?: LogPedido): Promise<Publicacao[]> {
  const anterior = estado.versao
  if (estado.chave !== chavePublica()) throw new Indisponivel()
  const atual = await obter(log, anterior?.etag)
  if (estado.chave !== chavePublica()) throw new Indisponivel()
  if (!atual) {
    estado.versao = undefined
    return []
  }
  if (atual.statusCode === 304) {
    if (!anterior) throw new Indisponivel()
    log?.blob('cache', anterior.tamanho)
    return anterior.fichas
  }
  const db = abrir(':memory:')
  try {
    db.deserialize(atual.dados)
    // A consulta pública não inicia migrações no armazenamento nem publica notícias.
    if (!emDev(process.env)) atualizarArquivo(db)
    db.exec('PRAGMA query_only=ON')
    const fichas = associarMarcas(db, publicadas(db))
    estado.versao = { etag: atual.etag, tamanho: atual.dados.byteLength, fichas }
    return fichas
  } finally {
    db.close()
  }
}

async function lerLote(estado: CachePublica, log?: LogPedido) {
  // Juntar os pedidos que chegaram antes do GET. Se este já partiu, o lote
  // seguinte revalida o ETag para detetar escritas feitas noutra instância.
  try {
    await (estado.ativa ?? setImmediate())
  } finally {
    estado.lote = undefined
  }
  if (cache !== estado) return
  try {
    estado.ativa = lerVersao(estado, log)
    return await estado.ativa
  } finally {
    estado.ativa = undefined
  }
}

export async function consultar(log?: LogPedido): Promise<Publicacao[]> {
  const chave = chavePublica()
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    if (cache?.chave !== chave) cache = { chave }
    const estado = cache
    const partilhada = !!estado.lote
    const fichas = await (estado.lote ??= lerLote(estado, log))
    if (cache === estado && fichas) {
      // Só quem iniciou o lote contabiliza o GET.
      if (partilhada && estado.versao) log?.blob('partilha', estado.versao.tamanho)
      return fichas
    }
    // Uma escrita local invalidou esta leitura. Nunca repor a versão antiga.
    if (chavePublica() !== chave) throw new Indisponivel()
  }
  throw new Indisponivel()
}

type Versao = { etag: string; dados: Uint8Array } | { etagEscrita: string }

// O ETag HTTP da descarga pode ter uma representação diferente da usada pela
// API de escrita. Confirma a mesma versão antes de usar a condição de head().
async function versaoDeEscrita(anterior: Versao, log?: LogPedido) {
  // O ETag recebido do próprio PUT já pode ser usado diretamente com If-Match.
  if ('etagEscrita' in anterior) return anterior.etagEscrita
  const { ficheiro, opcoes } = destino()
  const { etag } = await head(ficheiro, opcoes)
  if (!etag) throw new Indisponivel()
  if (etag !== anterior.etag) {
    const atual = await obter(log, anterior.etag)
    if (atual?.statusCode === 304) log?.blob('validacao', anterior.dados.byteLength)
    if (!atual || (atual.statusCode !== 304 && Buffer.compare(atual.dados, anterior.dados) !== 0))
      throw new Conflito()
  }
  return etag
}

async function guardar(db: Base, chave: string, anterior?: Versao, log?: LogPedido): Promise<Versao> {
  const imagem = db.serialize()
  verificarTamanho(imagem.byteLength, log)
  // Reutilizar o bloco devolvido pelo SQLite, respeitando o início e o comprimento da vista.
  const dados = Buffer.from(imagem.buffer, imagem.byteOffset, imagem.byteLength)
  let versao: Versao
  try {
    const etag = anterior && (await versaoDeEscrita(anterior, log))
    if (chave !== chavePublica()) throw new Indisponivel()
    const { ficheiro, opcoes } = destino()
    const resposta = await put(ficheiro, dados, {
      ...opcoes,
      access: 'private',
      contentType: 'application/octet-stream',
      addRandomSuffix: false,
      allowOverwrite: !!etag,
      ifMatch: etag,
    })
    if (!resposta.etag) throw new Indisponivel()
    versao = { etagEscrita: resposta.etag }
  } catch (e) {
    if (e instanceof Conflito || chave !== chavePublica()) throw e
    // O SDK pode repetir um pedido cuja primeira resposta se perdeu. Só
    // reconhece o sucesso se a imagem completa já estiver guardada.
    const confirmado = await obter(log).catch(() => null)
    if (confirmado?.statusCode !== 200 || !dados.equals(confirmado.dados)) {
      if (e instanceof BlobPreconditionFailedError) throw new Conflito()
      throw new Indisponivel()
    }
    versao = confirmado
  }
  cache = undefined
  log?.blob('gravacao', dados.byteLength)
  return versao
}

// Cada pedido trabalha sobre uma cópia em memória. Só há confirmação após a escrita
// condicional. Um conflito exige nova leitura, sem repetir decisões automaticamente.
export const abrirEdicao = (segredo: string, log?: LogPedido) => abrirEscrita(log, segredo)
export const abrirRecolha = (log?: LogPedido) => abrirEscrita(log)
async function abrirEscrita(log?: LogPedido, segredo?: string) {
  const chave = chavePublica()
  const atual = await obter(log)
  if (chave !== chavePublica() || atual?.statusCode === 304 || (!atual && segredo === undefined))
    throw new Indisponivel()
  const db = abrir(':memory:')
  try {
    if (atual) db.deserialize(atual.dados)
    else for (const ficha of amostra) criar(db, ficha, 'importação')
    if (segredo !== undefined) await sincronizarEditor(db, segredo)
    const alteracoes = () => Number(db.prepare('SELECT total_changes() AS n').get()!.n)
    let inicio = alteracoes()
    let versao: Versao | undefined = atual ?? undefined
    // A próxima gravação editorial ou recolha persiste a edição com o mesmo ETag.
    if (atual && segredo !== undefined && !emDev(process.env)) atualizarArquivo(db)
    return {
      db,
      async confirmar() {
        if (chave !== chavePublica()) throw new Indisponivel()
        const fim = alteracoes()
        if (fim === inicio) return
        indexarPainel(db)
        versao = await guardar(db, chave, versao, log)
        inicio = fim
      },
    }
  } catch (e) {
    db.close()
    throw e
  }
}
