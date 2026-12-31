import { randomUUID } from 'node:crypto'
import { get, put, head, BlobNotFoundError } from '@vercel/blob'
import { leerCuerpo } from '../data/cuerpo.ts'
import { assinar, confere, hash } from './grok-oauth.ts'
import { esquemaGrok, interpretarGrok, type SinalGrok } from './grok-pistas.ts'
import { responderMcp } from './transporte-mcp.ts'

export type Medidas = {
  estado: string
  recebidas: number
  inseridas?: number
  repetidas: number
  relidas?: number | null
}
type Entrada = { marca: string; instante: number; execucao?: string; pistas: SinalGrok[] }
type Bloco = { base: number; lotes: Entrada[]; vistos: string[] }
export interface Deposito {
  ler(nome: string): Promise<{ valor: Bloco; etag: string } | undefined>
  gravar(nome: string, valor: Bloco, etag?: string): Promise<void>
}
const tamanho = 24
const atual = 'fila-v2/atual.json'
const arquivo = (base: number) => 'fila-v2/bloco-' + base + '.json'
function deposito(prefixo: string): Deposito {
  return {
    async ler(nome) {
      nome = prefixo + nome
      let versao
      try {
        versao = await head(nome)
      } catch (e) {
        if (e instanceof BlobNotFoundError) return
        throw e
      }
      const obj = await get(nome, { access: 'private', useCache: false })
      if (!versao.etag || !obj || obj.statusCode !== 200 || obj.blob.size > 2_000_000) throw Error()
      const valor: Bloco = await new Response(obj.stream).json()
      return { valor, etag: versao.etag }
    },
    async gravar(nome, valor, etag) {
      nome = prefixo + nome
      await put(nome, JSON.stringify(valor), {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: !!etag,
        ifMatch: etag,
        contentType: 'application/json',
      })
    },
  }
}
const privado = deposito('')
export const diarioProducao = deposito('brechas-pt/grok/')
function conferir(b: Bloco) {
  if (
    !Number.isSafeInteger(b.base) ||
    b.base < 0 ||
    b.base % tamanho !== 0 ||
    !Array.isArray(b.lotes) ||
    b.lotes.length > tamanho ||
    !Array.isArray(b.vistos)
  )
    throw Error()
  return b
}
async function pagina(bd: Deposito, cursor: number) {
  const recente = conferir((await bd.ler(atual))?.valor ?? { base: 0, lotes: [], vistos: [] })
  const base = Math.floor(cursor / tamanho) * tamanho
  if (cursor > recente.base + recente.lotes.length) throw Error()
  if (cursor >= recente.base) return { bloco: recente, mais: false }
  const a = await bd.ler(arquivo(base))
  if (!a || conferir(a.valor).base !== base || a.valor.lotes.length !== tamanho) throw Error()
  return { bloco: a.valor, mais: true }
}
// Cada versão distinta é preservada. O histórico é imutável. Só o bloco
// corrente e o índice de repetições recentes mudam, no mesmo PUT condicional.
async function persistir(bd: Deposito, entrada: Entrada) {
  const unicas = new Map(entrada.pistas.map((p) => [hash(JSON.stringify(p)), p]))
  for (let i = 0; i < 5; i++) {
    const anterior = await bd.ler(atual)
    const b = conferir(anterior?.valor ?? { base: 0, lotes: [], vistos: [] })
    const vistos = new Set(b.vistos)
    const novas = [...unicas].filter(([id]) => !vistos.has(id))
    if (!novas.length) return 0
    let { base, lotes } = b
    if (lotes.length === tamanho) {
      const fixo = { base, lotes, vistos: [] }
      await bd.gravar(arquivo(base), fixo).catch(() => undefined)
      const copia = await bd.ler(arquivo(base))
      if (JSON.stringify(copia?.valor) !== JSON.stringify(fixo)) throw Error()
      base += tamanho
      lotes = []
    }
    const lote = { ...entrada, pistas: novas.map(([, p]) => p) }
    const cursor = base + lotes.length
    const seguinte = {
      base,
      lotes: [...lotes, lote],
      vistos: [...vistos, ...novas.map(([id]) => id)].slice(-4096),
    }
    // Uma escrita concorrente ou uma resposta perdida exige reler o lote.
    const esperado = JSON.stringify(lote)
    await bd.gravar(atual, seguinte, anterior?.etag).catch(() => undefined)
    const { bloco } = await pagina(bd, cursor)
    const guardado = bloco.lotes[cursor - bloco.base]
    if (JSON.stringify(guardado) === esperado) return novas.length
    if (!guardado || guardado.marca === entrada.marca) throw Error()
  }
  throw Error()
}

// Usar o diário do próprio projeto em produção, sem publicar uma rota de leitura.
export async function lerLotes(bd: Deposito, cursor: number) {
  if (!Number.isSafeInteger(cursor) || cursor < 0) throw Error()
  const { bloco, mais } = await pagina(bd, cursor)
  const lotes = bloco.lotes.slice(cursor - bloco.base)
  return { lotes, mais, proximo: cursor + lotes.length }
}

// Só a aplicação DEV pode consultar o diário novo. Nenhum parâmetro escolhe
// uma base, um caminho ou uma origem. O token MCP não permite leituras.
export async function consultarFila(req: Request, segredo: string, bd: Deposito = privado) {
  const negar = () => new Response(null, { status: 403 })
  if (
    req.method !== 'POST' ||
    req.headers.has('authorization') ||
    req.headers.has('origin') ||
    req.headers.get('content-type') !== 'application/json'
  )
    return negar()
  const bytes = await leerCuerpo(req, 256)
  if (!bytes) return negar()
  const corpo = new TextDecoder().decode(bytes)
  if (!confere(req.headers.get('x-fila-grok'), assinar(segredo, 'fila-dev-v2:' + corpo))) return negar()
  const { cursor, instante, nonce } = JSON.parse(corpo)
  if (
    !Number.isSafeInteger(cursor) ||
    cursor < 0 ||
    !Number.isSafeInteger(instante) ||
    Math.abs(Date.now() - instante) > 30000 ||
    !/^[a-f0-9]{32}$/.test(nonce)
  )
    return negar()
  const body = JSON.stringify(await lerLotes(bd, cursor))
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json',
      'X-Fila-Grok': assinar(segredo, 'resposta-v2:' + corpo + ':' + body),
    },
  })
}

const ferramenta = {
  name: 'submeter_pistas_grok',
  description:
    'Envia até cinco pistas públicas por pedido para análise privada em DEV. Usa dry_run=false para guardar e true para simular. A confirmação de leitura verifica apenas a gravação. O agente cruza as pistas com fontes independentes. Sem publicação. Omite dados pessoais e material ilícito.',
  inputSchema: esquemaGrok,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}
const erro = (text: string) => ({ isError: true, content: [{ type: 'text', text }] })
export function receberPistas(
  req: Request,
  medir: (m: Medidas) => void,
  bd: Deposito = privado,
  teste?: string,
  producao = false,
) {
  return responderMcp(req, {
    publica: false,
    servidor: producao
      ? { name: 'brechas-pt-grok', title: 'Brechas.pt · Pistas', version: '1.0.0' }
      : { name: 'brechas-pt-teste', title: 'Brechas.pt · Pistas DEV', version: '2.0.0' },
    ferramenta: producao
      ? {
          ...ferramenta,
          description:
            'Envia até cinco pistas públicas sobre Portugal para análise privada pelo agente do Brechas.pt. Usa dry_run=false para guardar e true para simular. A releitura confirma apenas a gravação. Não publica nem permite consultar a fila. Omite dados pessoais e material ilícito.',
        }
      : ferramenta,
    async executar(args) {
      const instante = Date.now()
      let lote
      try {
        lote = interpretarGrok(args, instante)
      } catch {
        medir({ estado: 'fila_invalida', recebidas: 0, repetidas: 0 })
        return erro('Lote inválido. Confirma formato, fontes, país e datas. Nenhuma pista gravada.')
      }
      const { dados, simular, total } = lote
      const gravar = !simular && total > 0
      const distintas = new Set(dados.leads.map((p) => hash(JSON.stringify(p)))).size
      let inseridas = 0
      if (gravar)
        try {
          inseridas = await persistir(bd, {
            marca: randomUUID(),
            instante,
            execucao: dados.execution_id ?? undefined,
            pistas: dados.leads,
          })
        } catch {
          medir({ estado: 'fila_sem_confirmacao', recebidas: total, repetidas: total - distintas })
          return erro('Gravação não confirmada. Repete o mesmo lote.')
        }
      const repetidas = total - (gravar ? inseridas : distintas)
      const resultado = {
        ...(producao ? { environment: 'production' } : { environment: 'test', stage: 'dev', test_id: teste }),
        dry_run: simular,
        received: total,
        unique_in_batch: distintas,
        inserted: inseridas,
        duplicates: repetidas,
        read_back: gravar ? distintas : null,
        verified: gravar,
        published: 0,
      }
      medir({
        estado: gravar ? 'fila_guardada' : simular ? 'fila_simulacao' : 'fila_vazia',
        recebidas: total,
        inseridas,
        repetidas,
        relidas: resultado.read_back,
      })
      return { structuredContent: resultado, content: [{ type: 'text', text: JSON.stringify(resultado) }] }
    },
  })
}
