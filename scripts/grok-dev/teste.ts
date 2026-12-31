import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { get } from '@vercel/blob'
import { leerCuerpo } from '../../src/data/cuerpo.ts'
import { assinaturaConsulta, confere, portal } from '../../src/server/grok-oauth.ts'
import { prefixoGrok, validarGrok } from '../../src/server/grok-pistas.ts'
export interface DepositoTeste {
  ler(caminho: string): Promise<Uint8Array | undefined>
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
