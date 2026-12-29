import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob'
import { atualizarArquivo } from './recolha.ts'
import { abrir, type Base } from './db.ts'
import { criar, publicadas } from './editorial.ts'
import { sincronizarEditor } from './auth.ts'
import { identificador, type Publicacao } from '../data/registro.ts'
import { amostra } from '../../scripts/amostra.ts'

const ficheiro = 'brechas-pt/registo-v1.sqlite'
const maximo = 8 * 1024 * 1024
export class Conflito extends Error {}
export class Indisponivel extends Error {}

// Usa um armazenamento exclusivo de produção. Nenhuma pré-visualização abre esta base.
export function configuracao(env: NodeJS.ProcessEnv) {
  const producao = env.VERCEL_ENV === 'production'
  const dominio = env.VERCEL_PROJECT_PRODUCTION_URL
  const origem = env.BRECHAS_ORIGIN || (dominio ? 'https://' + dominio : '')
  const persistente = producao && !!(env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN)
  const segredo = env.BRECHAS_ADMIN_PASSWORD ?? ''
  const editar =
    persistente && origem.startsWith('https://') && segredo.trim().length >= 15 && segredo.length <= 256
  return { origem, persistente, editar }
}

export const exemplos: Publicacao[] = amostra.map((f) => ({
  ...f,
  id: identificador(f.entidade) + '-' + f.data,
  publicada: f.data,
}))

// A cache contém apenas o que já é público. Valida sempre a revisão no armazenamento.
let cache: { etag: string; fichas: Publicacao[] } | undefined
async function obter(etag?: string) {
  const item = await get(ficheiro, { access: 'private', useCache: false, ifNoneMatch: etag })
  if (!item || item.statusCode === 304) return item
  if (!item.blob.etag || (item.blob.size ?? 0) > maximo) throw new Indisponivel()
  const dados = new Uint8Array(await new Response(item.stream).arrayBuffer())
  if (!dados.length || dados.byteLength > maximo) throw new Indisponivel()
  return { statusCode: 200 as const, etag: item.blob.etag, dados }
}

export async function consultar(): Promise<Publicacao[]> {
  const anterior = cache
  const atual = await obter(anterior?.etag)
  if (!atual) return []
  if (atual.statusCode === 304) {
    if (!anterior) throw new Indisponivel()
    return anterior.fichas
  }
  const db = abrir(':memory:')
  try {
    db.deserialize(atual.dados)
    atualizarArquivo(db)
    db.exec('PRAGMA query_only=ON')
    const fichas = publicadas(db)
    cache = { etag: atual.etag, fichas }
    return fichas
  } finally {
    db.close()
  }
}

type Leitura = { etag: string; dados: Uint8Array }

// O ETag HTTP da descarga pode ter uma representação diferente da usada pela
// API de escrita. Confirma a mesma versão antes de usar a condição de head().
async function versaoDeEscrita(anterior: Leitura) {
  const { etag } = await head(ficheiro)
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
    await put(ficheiro, dados, {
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
  if (atual?.statusCode === 304) throw new Indisponivel()
  const db = abrir(':memory:')
  try {
    if (atual) db.deserialize(atual.dados)
    else for (const ficha of amostra) criar(db, ficha, 'importação')
    if (segredo !== undefined) await sincronizarEditor(db, segredo)
    const alteracoes = () => Number(db.prepare('SELECT total_changes() AS n').get()!.n)
    const inicio = alteracoes()
    // A próxima gravação editorial ou recolha persiste a edição com o mesmo ETag.
    if (atual && segredo !== undefined) atualizarArquivo(db)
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
