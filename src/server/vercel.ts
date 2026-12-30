import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob'
import { createHash } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import { armazenamentoDev, emDev, dominioDev } from './ambiente.ts'
import { atualizarArquivo } from './recolha.ts'
import { abrir, type Base } from './db.ts'
import { criar, publicadas } from './editorial.ts'
import { sincronizarEditor } from './auth.ts'
import { identificador, type Publicacao } from '../data/registro.ts'
import { amostra } from '../../scripts/amostra.ts'

function destino() {
  const dev = armazenamentoDev(process.env)
  if (dev) return { ficheiro: dev.ficheiro, opcoes: { storeId: dev.storeId } }
  if (process.env.VERCEL_ENV !== 'production') throw new Indisponivel()
  return { ficheiro: 'brechas-pt/registo-v1.sqlite', opcoes: {} }
}
const maximo = 8 * 1024 * 1024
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
  versao?: { etag: string; fichas: Publicacao[] }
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

async function obter(etag?: string) {
  const { ficheiro, opcoes } = destino()
  const item = await get(ficheiro, { ...opcoes, access: 'private', useCache: false, ifNoneMatch: etag })
  if (!item && emDev(process.env)) throw new Indisponivel()
  if (!item || item.statusCode === 304) return item
  if (!item.blob.etag || (item.blob.size ?? 0) > maximo) throw new Indisponivel()
  const dados = new Uint8Array(await new Response(item.stream).arrayBuffer())
  if (!dados.length || dados.byteLength > maximo) throw new Indisponivel()
  return { statusCode: 200 as const, etag: item.blob.etag, dados }
}

async function lerVersao(estado: CachePublica): Promise<Publicacao[]> {
  const anterior = estado.versao
  if (estado.chave !== chavePublica()) throw new Indisponivel()
  const atual = await obter(anterior?.etag)
  if (estado.chave !== chavePublica()) throw new Indisponivel()
  if (!atual) {
    estado.versao = undefined
    return []
  }
  if (atual.statusCode === 304) {
    if (!anterior) throw new Indisponivel()
    return anterior.fichas
  }
  const db = abrir(':memory:')
  try {
    db.deserialize(atual.dados)
    // A consulta pública não inicia migrações no armazenamento nem publica notícias.
    if (!emDev(process.env)) atualizarArquivo(db)
    db.exec('PRAGMA query_only=ON')
    const fichas = publicadas(db)
    estado.versao = { etag: atual.etag, fichas }
    return fichas
  } finally {
    db.close()
  }
}

async function lerLote(estado: CachePublica) {
  // Juntar os pedidos que chegaram antes do GET. Se este já partiu, o lote
  // seguinte revalida o ETag para detetar escritas feitas noutra instância.
  try {
    await (estado.ativa ?? setImmediate())
  } finally {
    estado.lote = undefined
  }
  if (cache !== estado) return
  try {
    estado.ativa = lerVersao(estado)
    return await estado.ativa
  } finally {
    estado.ativa = undefined
  }
}

export async function consultar(): Promise<Publicacao[]> {
  const chave = chavePublica()
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    if (cache?.chave !== chave) cache = { chave }
    const estado = cache
    const fichas = await (estado.lote ??= lerLote(estado))
    if (cache === estado && fichas) return fichas
    // Uma escrita local invalidou esta leitura. Nunca repor a versão antiga.
    if (chavePublica() !== chave) throw new Indisponivel()
  }
  throw new Indisponivel()
}

type Leitura = { etag: string; dados: Uint8Array }

// O ETag HTTP da descarga pode ter uma representação diferente da usada pela
// API de escrita. Confirma a mesma versão antes de usar a condição de head().
async function versaoDeEscrita(anterior: Leitura) {
  const { ficheiro, opcoes } = destino()
  const { etag } = await head(ficheiro, opcoes)
  if (!etag) throw new Indisponivel()
  if (etag !== anterior.etag) {
    const atual = await obter(anterior.etag)
    if (!atual || (atual.statusCode !== 304 && !Buffer.from(atual.dados).equals(anterior.dados)))
      throw new Conflito()
  }
  return etag
}

async function guardar(db: Base, anterior?: Leitura) {
  const dados = Buffer.from(db.serialize())
  if (dados.byteLength > maximo) throw new Indisponivel()
  try {
    const etag = anterior && (await versaoDeEscrita(anterior))
    const { ficheiro, opcoes } = destino()
    await put(ficheiro, dados, {
      ...opcoes,
      access: 'private',
      contentType: 'application/octet-stream',
      addRandomSuffix: false,
      allowOverwrite: !!etag,
      ifMatch: etag,
    })
    cache = undefined
  } catch (e) {
    if (e instanceof Conflito) throw e
    // O SDK pode repetir um pedido cuja primeira resposta se perdeu. Só
    // reconhece o sucesso se a imagem completa já estiver guardada.
    const confirmado = await obter().catch(() => null)
    if (confirmado?.statusCode === 200 && dados.equals(confirmado.dados)) {
      cache = undefined
      return
    }
    if (e instanceof BlobPreconditionFailedError) throw new Conflito()
    throw new Indisponivel()
  }
}

// Cada pedido trabalha sobre uma cópia em memória. Só há confirmação após a escrita
// condicional. Um conflito exige nova leitura, sem repetir decisões automaticamente.
export const abrirEdicao = (segredo: string) => abrirEscrita(segredo)
export const abrirRecolha = () => abrirEscrita()
async function abrirEscrita(segredo?: string) {
  const atual = await obter()
  if (atual?.statusCode === 304 || (!atual && segredo === undefined)) throw new Indisponivel()
  const db = abrir(':memory:')
  try {
    if (atual) db.deserialize(atual.dados)
    else for (const ficha of amostra) criar(db, ficha, 'importação')
    if (segredo !== undefined) await sincronizarEditor(db, segredo)
    const alteracoes = () => Number(db.prepare('SELECT total_changes() AS n').get()!.n)
    const inicio = alteracoes()
    // A próxima gravação editorial ou recolha persiste a edição com o mesmo ETag.
    if (atual && segredo !== undefined && !emDev(process.env)) atualizarArquivo(db)
    return {
      db,
      async confirmar() {
        if (alteracoes() !== inicio) await guardar(db, atual ?? undefined)
      },
    }
  } catch (e) {
    db.close()
    throw e
  }
}
