import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { get, put } from '@vercel/blob'
import { leerCuerpo } from '../../src/data/cuerpo.ts'
import { esquemaGrok, validarGrok } from '../../src/server/grok-pistas.ts'
import { responderMcp } from '../../src/server/transporte-mcp.ts'
import type { Medidas } from './pistas.ts'

type Pistas = ReturnType<typeof validarGrok>['pistas']
export interface DepositoTeste {
  ler(caminho: string): Promise<Uint8Array | undefined>
  criar(caminho: string, imagem: Uint8Array): Promise<void>
}
const maxBytes = 128 * 1024
const privado: DepositoTeste = {
  async ler(caminho) {
    const obj = await get(caminho, { access: 'private', useCache: false })
    if (!obj) return
    if (obj.statusCode !== 200 || obj.blob.size > maxBytes) throw Error()
    const bytes = await leerCuerpo(new Response(obj.stream), maxBytes)
    if (!bytes?.length) throw Error()
    return bytes
  },
  async criar(caminho, imagem) {
    await put(caminho, Buffer.from(imagem), {
      access: 'private',
      contentType: 'application/vnd.sqlite3',
      addRandomSuffix: false,
      allowOverwrite: false,
      ttlDays: 1,
    })
  },
}

// Um único lote imutável por autorização. O cliente nunca controla o caminho,
// o identificador do ensaio ou qualquer instrução SQL.
function serializar(pistas: Pistas, marca: string) {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(
      'CREATE TABLE teste (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, data TEXT NOT NULL, fonte TEXT UNIQUE NOT NULL, marca TEXT NOT NULL) STRICT, WITHOUT ROWID',
    )
    const inserir = db.prepare('INSERT INTO teste(id,titulo,data,fonte,marca) VALUES (?,?,?,?,?)')
    for (const p of pistas) inserir.run(p.id, p.titulo, p.data, p.fonte, marca)
    return db.serialize()
  } finally {
    db.close()
  }
}

function conferir(bytes: Uint8Array, pistas: Pistas, marca: string) {
  if (!bytes.length || bytes.byteLength > maxBytes) throw Error()
  const db = new DatabaseSync(':memory:')
  try {
    db.deserialize(bytes)
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
    if (db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok') throw Error()
    const linhas = db.prepare('SELECT id,titulo,data,fonte,marca FROM teste LIMIT 6').all()
    if (
      linhas.length !== pistas.length ||
      !pistas.every((p) =>
        linhas.some(
          (l) => l.id === p.id && l.titulo === p.titulo && l.data === p.data && l.fonte === p.fonte,
        ),
      )
    )
      return undefined
    return { guardadas: linhas.length, novas: linhas.every((l) => l.marca === marca) ? linhas.length : 0 }
  } finally {
    db.close()
  }
}

async function persistir(id: string, pistas: Pistas, bd: DepositoTeste) {
  if (!/^[a-f0-9]{32}$/.test(id) || !pistas.length || pistas.length > 5) throw Error()
  const caminho = 'testes/grok/' + id + '.sqlite'
  const marca = randomBytes(16).toString('hex')
  let bytes = await bd.ler(caminho)
  if (!bytes) {
    // Uma resposta perdida ou dois pedidos simultâneos exigem reler o Blob.
    // Só a marca que ficou persistida pode reclamar inserções.
    await bd.criar(caminho, serializar(pistas, marca)).catch(() => undefined)
    bytes = await bd.ler(caminho)
  }
  if (!bytes) throw Error()
  return conferir(bytes, pistas, marca)
}

const ferramenta = {
  name: 'submeter_pistas_grok',
  description:
    'Ensaio isolado de receção. Guarda um único lote de uma a cinco pistas públicas numa base de teste temporária com dry_run=false. Volta a ler a base e verifica cada campo. Repetir o mesmo lote não cria registos. Sem acesso à fila editorial ou publicação. Omite dados pessoais e material obtido ilicitamente.',
  inputSchema: esquemaGrok,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}
const erro = (text: string) => ({ isError: true, content: [{ type: 'text', text }] })
export function testarPistas(
  req: Request,
  id: string,
  medir: (m: Medidas) => void,
  bd: DepositoTeste = privado,
) {
  return responderMcp(req, {
    publica: false,
    servidor: { name: 'brechas-pt-teste', title: 'Brechas.pt · Teste isolado', version: '1.0.0' },
    ferramenta,
    async executar(args) {
      let lote
      try {
        lote = validarGrok(args)
      } catch {
        medir({ estado: 'teste_invalido', recebidas: 0, repetidas: 0 })
        return erro('Lote inválido. Confirma o formato, a fonte, o país e a data de publicação.')
      }
      const { pistas, simular, total } = lote
      let inseridas = 0,
        guardadas = 0
      const gravar = !simular && total > 0
      if (gravar) {
        try {
          const resultado = await persistir(id, pistas, bd)
          if (!resultado) {
            medir({ estado: 'teste_outro_lote', recebidas: total, repetidas: total - pistas.length })
            return erro(
              'Já existe um lote diferente neste teste. Para um novo ensaio autoriza outra ligação de teste.',
            )
          }
          inseridas = resultado.novas
          guardadas = resultado.guardadas
        } catch {
          medir({ estado: 'teste_sem_confirmacao', recebidas: total, repetidas: total - pistas.length })
          return erro('A leitura da base de teste não confirmou a gravação. Não declares sucesso.')
        }
      }
      const repetidas = total - (gravar ? inseridas : pistas.length)
      const dados = {
        environment: 'test',
        test_id: id,
        dry_run: simular,
        received: total,
        unique_in_batch: pistas.length,
        inserted: inseridas,
        duplicates: repetidas,
        read_back: gravar ? guardadas : null,
        verified: gravar,
        published: 0,
      }
      medir({
        estado: gravar ? 'teste_verificado' : simular ? 'teste_simulacao' : 'teste_vazio',
        recebidas: total,
        inseridas,
        repetidas,
        ensaio: id,
        relidas: dados.read_back,
      })
      return { structuredContent: dados, content: [{ type: 'text', text: JSON.stringify(dados) }] }
    },
  })
}
