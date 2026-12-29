import { get, put, BlobPreconditionFailedError } from '@vercel/blob'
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
    db.exec('PRAGMA query_only=ON')
    const fichas = publicadas(db)
    cache = { etag: atual.etag, fichas }
    return fichas
  } finally {
    db.close()
  }
}

async function guardar(db: Base, etag?: string) {
  const dados = db.serialize()
  if (dados.byteLength > maximo) throw new Indisponivel()
  try {
    await put(ficheiro, Buffer.from(dados), {
      access: 'private',
      contentType: 'application/octet-stream',
      addRandomSuffix: false,
      allowOverwrite: !!etag,
      ifMatch: etag,
    })
    cache = undefined
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError) throw new Conflito()
    throw new Indisponivel()
  }
}

// Cada pedido trabalha sobre uma cópia em memória. Só há confirmação após a escrita
// condicional. Um conflito exige nova leitura, sem repetir decisões automaticamente.
export async function abrirEdicao(segredo: string) {
  const atual = await obter()
  if (atual?.statusCode === 304) throw new Indisponivel()
  const db = abrir(':memory:')
  try {
    if (atual) db.deserialize(atual.dados)
    else for (const ficha of amostra) criar(db, ficha, 'importação')
    await sincronizarEditor(db, segredo)
    const alteracoes = () => Number(db.prepare('SELECT total_changes() AS n').get()!.n)
    const inicio = alteracoes()
    return {
      db,
      async confirmar() {
        if (alteracoes() !== inicio) await guardar(db, atual?.etag)
      },
    }
  } catch (e) {
    db.close()
    throw e
  }
}
