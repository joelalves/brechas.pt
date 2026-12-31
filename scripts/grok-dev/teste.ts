import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { get, put } from '@vercel/blob'
import { leerCuerpo } from '../../src/data/cuerpo.ts'
import { assinaturaConsulta, confere, portal } from '../../src/server/grok-oauth.ts'
import { esquemaGrok, prefixoGrok, validarGrok } from '../../src/server/grok-pistas.ts'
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

function lerLinhas(bytes: Uint8Array) {
  if (!bytes.length || bytes.byteLength > maxBytes) throw Error()
  const db = new DatabaseSync(':memory:')
  try {
    db.deserialize(bytes)
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
    if (db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok') throw Error()
    return db.prepare('SELECT id,titulo,data,fonte,marca FROM teste LIMIT 6').all()
  } finally {
    db.close()
  }
}

function conferir(bytes: Uint8Array, pistas: Pistas, marca: string) {
  const linhas = lerLinhas(bytes)
  if (
    linhas.length !== pistas.length ||
    !pistas.every((p) =>
      linhas.some((l) => l.id === p.id && l.titulo === p.titulo && l.data === p.data && l.fonte === p.fonte),
    )
  )
    return undefined
  return { guardadas: linhas.length, novas: linhas.every((l) => l.marca === marca) ? linhas.length : 0 }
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

// A escolha do lote pertence exclusivamente ao serviço isolado. O portal
// autentica o editor, mas nunca recebe os registos, nem o ficheiro SQLite.
function validarConsulta(entrada: string, segredo: string) {
  const partes = /^bilhete=((\d{13})\.[a-f0-9]{32})\.([\w-]{43})$/.exec(entrada)
  if (!partes) return false
  const idade = Date.now() - Number(partes[2])
  return idade >= -5000 && idade < 60000 && confere(partes[3], assinaturaConsulta(segredo, partes[1]))
}

function verificarPistas(bytes: Uint8Array, dia: number) {
  const linhas = lerLinhas(bytes)
  if (linhas.length !== 2) throw Error()
  const leads = linhas.map((l) => ({
    title:
      typeof l.titulo === 'string' && l.titulo.startsWith(prefixoGrok)
        ? l.titulo.slice(prefixoGrok.length)
        : null,
    country: 'PT',
    publication_date: l.data,
    sources: [{ url: l.fonte }],
    requires_editorial_validation: true,
  }))
  const { pistas } = validarGrok({ source: 'grok', status: 'success', total_leads: leads.length, leads }, dia)
  if (
    pistas.length !== linhas.length ||
    !pistas.every((p, i) => {
      const l = linhas[i]
      return p.id === l.id && p.titulo === l.titulo && p.data === l.data && p.fonte === l.fonte
    })
  )
    throw Error()
  return pistas
}

const escapar = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
function painel(conteudo: string, status = 200) {
  const nonce = randomBytes(18).toString('base64')
  return new Response(
    `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>Pistas guardadas</title>
  <style nonce="${nonce}">
  body{margin:0;color:#1a2221;font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
  article,p{background:#fcfbf8;border:1px solid #d6ddd9;border-radius:12px;padding:1.15rem;margin:0 0 .85rem}
  h2{font:600 clamp(21px,3vw,26px)/1.2 Georgia,serif;margin:.45rem 0 .7rem}
  b,a{color:#075947}b{font-size:.84rem;letter-spacing:.025em}a{display:block;text-underline-offset:.2em}
  small{display:block;color:#525c5a;margin-top:.8rem}code{font-size:.88rem}
  </style></head><body>${conteudo}</body></html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors ${portal}`,
      },
    },
  )
}

async function abrirVista(selecao: string | undefined, bd: Pick<DepositoTeste, 'ler'>) {
  // O Blob com TTL de um dia vence à meia-noite UTC seguinte às 24 h.
  const lote = /^([a-f0-9]{32})\.(\d{4}-\d{2}-\d{2})$/.exec(selecao ?? '')
  if (!lote) return
  const dia = Date.parse(lote[2] + 'T00:00:00Z')
  const limite = dia + 2 * 86400000
  if (!Number.isFinite(dia) || Date.now() < dia || Date.now() >= limite) return
  const bytes = await bd.ler('testes/grok/' + lote[1] + '.sqlite')
  if (bytes) return { inicio: lote[2], limite, pistas: verificarPistas(bytes, dia) }
}

// Apenas um resultado booleano para o diagnóstico no domínio protegido.
export async function vistaPronta(selecao?: string) {
  return !!(await abrirVista(selecao, privado))
}

export async function consultarTeste(
  req: Request,
  segredo: string,
  selecao?: string,
  bd: Pick<DepositoTeste, 'ler'> = privado,
) {
  if (
    req.method !== 'POST' ||
    req.headers.get('origin') !== portal ||
    req.headers.get('sec-fetch-dest') !== 'iframe' ||
    req.headers.has('authorization') ||
    req.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded'
  )
    return new Response(null, { status: 403 })
  const corpo = await leerCuerpo(req, 160)
  if (!corpo || !validarConsulta(new TextDecoder().decode(corpo), segredo))
    return painel('<p>O pedido de consulta expirou. Atualiza a consulta no backoffice.</p>', 403)
  try {
    const vista = await abrirVista(selecao, bd)
    if (!vista)
      return painel(
        '<p>A base do ensaio já não está disponível. As pistas de teste são temporárias.</p>',
        410,
      )
    const { inicio, limite, pistas } = vista
    const data = (iso: string) => iso.split('-').reverse().join('/')
    const fichas = pistas
      .map(
        (p, i) => `<article>
      <b>Grok · Por verificar · ${i + 1} de ${pistas.length}</b>
      <h2>${escapar(p.titulo.slice(prefixoGrok.length))}</h2>
      Data da publicação original · <time datetime="${p.data}">${data(p.data)}</time>
      <a target="_blank" rel="noopener noreferrer" href="${escapar(p.fonte)}">${escapar(p.fonte)}</a>
      <small>Identificador da pista · <code>${escapar(p.id)}</code></small>
      </article>`,
      )
      .join('')
    return painel(
      fichas +
        `<small>Ensaio de ${data(inicio)} · Consulta disponível até às 00h00 de ${data(new Date(limite).toISOString().slice(0, 10))} UTC.</small>`,
    )
  } catch {
    return painel('<p>Não foi possível confirmar os dados na base de teste. Volta a tentar.</p>', 503)
  }
}
