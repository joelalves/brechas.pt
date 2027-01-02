import { normalizar } from '../data/busqueda.ts'
import { protegerEdicao } from './rascunhos.ts'
import { paginacao } from '../data/paginacao.ts'
import { comDecisao, idsComDecisao } from './decisoes.ts'
import { chaveProcesso, type Sancao } from '../data/sancoes.ts'
import { randomUUID } from 'node:crypto'
import { transacao, type Base } from './db.ts'
import {
  identificador,
  validar,
  ErroEditorial,
  type Ficha,
  type Publicacao,
  type Estado,
} from '../data/registro.ts'

export interface Registo {
  id: string
  versao: number
  estado: Estado
  trabalho: Ficha
  publicada: string | null
  atualizada: string
}
interface Linha extends Omit<Registo, 'trabalho'> {
  trabalho: string
}
type Evento = { autor: string; instante: string; acao: string; motivo: string; versao: number }
const campos = 'id,versao,estado,trabalho,publicada,atualizada'
const ler = (linha: unknown): Registo => {
  const r = linha as Linha
  return { ...r, trabalho: comDecisao(r.id, JSON.parse(r.trabalho)) }
}
export function obter(db: Base, id: string) {
  const r = db.prepare(`SELECT ${campos} FROM fichas WHERE id = ?`).get(id)
  return r ? ler(r) : null
}
const tamanho = 25
const ordem = 'ORDER BY atualizada DESC, rowid DESC'
export function painel(db: Base) {
  return db.prepare(`SELECT ${campos} FROM fichas ${ordem}`).all().map(ler)
}

// A vista paginada só abre as fichas apresentadas.
export function paginaPainel(db: Base, params: URLSearchParams) {
  const estado = params.get('estado') || ''
  const q = (params.get('q') || '').trim().slice(0, 100)
  const termo = q && normalizar(q)
  const contagens = new Map<string, number>()
  let total = 0
  for (const r of db.prepare('SELECT estado, count(*) AS n FROM fichas GROUP BY estado').all()) {
    contagens.set(String(r.estado), Number(r.n))
    total += Number(r.n)
  }
  const onde = estado ? 'WHERE estado = ?' : ''
  const valores = estado ? [estado] : []
  const chaves: number[] = []
  if (termo) {
    // Com texto, ler apenas as chaves e os dois campos pesquisáveis antes de paginar.
    // A correspondência é literal, incluindo % e _, e ignora acentos.
    const texto = "json_extract(trabalho, '$.entidade') || ' ' || json_extract(trabalho, '$.titulo')"
    const consulta = db.prepare(`SELECT rowid, ${texto} AS texto FROM fichas ${onde} ${ordem}`)
    for (const r of consulta.iterate(...valores)) {
      if (normalizar(String(r.texto)).includes(termo)) chaves.push(Number(r.rowid))
    }
  }
  const encontrados = termo ? chaves.length : estado ? (contagens.get(estado) ?? 0) : total
  const pagina = paginacao(encontrados, params.get('pagina'), tamanho)
  const { inicio, fim } = pagina
  const linhas = termo
    ? db
        .prepare(`SELECT ${campos} FROM fichas WHERE rowid IN (SELECT value FROM json_each(?)) ${ordem}`)
        .all(JSON.stringify(chaves.slice(inicio, fim)))
    : db
        .prepare(`SELECT ${campos} FROM fichas ${onde} ${ordem} LIMIT ? OFFSET ?`)
        .all(...valores, tamanho, inicio)
  return { q, estado, total, contagens, pagina, lista: linhas.map(ler) }
}
export function historico(db: Base, id: string) {
  return db
    .prepare('SELECT autor,instante,acao,motivo,versao FROM historico WHERE ficha=? ORDER BY seq DESC')
    .all(id) as unknown as Evento[]
}
// A consulta pública nunca seleciona os campos de trabalho nem os motivos internos.
export function publicadas(db: Base): Publicacao[] {
  return db
    .prepare(
      `SELECT id,visivel,publicada,(SELECT MAX(instante) FROM historico
        WHERE ficha=fichas.id AND acao IN ('Validação editorial','Correção validada e publicada','Publicação')) AS revista
      FROM fichas WHERE visivel IS NOT NULL
    ORDER BY json_extract(visivel,'$.data') DESC, publicada DESC`,
    )
    .all()
    .map((r) => ({
      ...comDecisao(String(r.id), JSON.parse(String(r.visivel))),
      id: String(r.id),
      publicada: String(r.publicada),
      ...(r.revista ? { revista: String(r.revista) } : {}),
    }))
}
// A validação editorial compara versões públicas. O agente deve também
// evitar colisões com processos incluídos em rascunhos e retiradas.
export function fichaComProcesso(db: Base, id: string, sancao: Sancao, origem: 'visivel' | 'trabalho') {
  const coluna = origem === 'visivel' ? 'visivel' : 'trabalho'
  const ordem = origem === 'visivel' ? "ORDER BY json_extract(visivel,'$.data') DESC, publicada DESC" : ''
  const consulta = db.prepare(`SELECT id,${coluna} AS ficha FROM fichas
    WHERE id<>? AND ${coluna} IS NOT NULL
    AND (json_type(${coluna},'$.sancao')='object' OR id IN (SELECT value FROM json_each(?)))
    ${ordem}`)
  const chave = chaveProcesso(sancao)
  for (const r of consulta.iterate(id, JSON.stringify(idsComDecisao))) {
    const f = comDecisao(String(r.id), JSON.parse(String(r.ficha)))
    if (f.sancao && chaveProcesso(f.sancao) === chave) return f
  }
}

function anotar(db: Base, id: string, v: number, autor: string, data: string, acao: string, motivo = '') {
  db.prepare('INSERT INTO historico(ficha,versao,autor,instante,acao,motivo) VALUES (?,?,?,?,?,?)').run(
    id,
    v,
    autor,
    data,
    acao,
    motivo,
  )
}
export function criar(db: Base, f: Ficha, autor: string) {
  return transacao(db, () => inserirRascunho(db, f, autor))
}

// A investigação e todas as suas associações são confirmadas na mesma transação.
export function inserirRascunho(db: Base, f: Ficha, autor: string) {
  if (!db.isTransaction) throw new Error('Falta a transação editorial.')
  validar(f, false)
  const data = new Date().toISOString()
  const id = identificador(f.entidade) + '-' + randomUUID().slice(0, 8)
  db.prepare("INSERT INTO fichas(id,estado,versao,trabalho,atualizada) VALUES (?,'Rascunho',1,?,?)").run(
    id,
    JSON.stringify(f),
    data,
  )
  anotar(db, id, 1, autor, data, 'Criação')
  return id
}
// Só o importador pode usar esta via. Não é uma ação aceite no formulário editorial.
// A transação da recolha inclui ainda a deduplicação e o registo da execução.
export function publicarAutomaticamente(db: Base, f: Ficha, original?: Pick<Registo, 'id'>, edicao?: string) {
  validar(f)
  const data = edicao ?? new Date().toISOString()
  const id = original?.id ?? identificador(f.entidade) + '-' + (edicao ? f.data : randomUUID().slice(0, 8))
  const json = JSON.stringify(f)
  const visivel = JSON.stringify({ ...f, automatica: true })
  if (original) {
    const resultado = db
      .prepare(
        `UPDATE fichas SET estado='Por validar', versao=2, publicada=?, atualizada=?, visivel=?
      WHERE id=? AND estado='Rascunho' AND versao=1 AND trabalho=? AND publicada IS NULL
      AND EXISTS(SELECT 1 FROM historico WHERE ficha=? AND versao=1 AND autor='importação')`,
      )
      .run(data, data, visivel, id, json, id)
    if (!resultado.changes) return
  } else {
    db.prepare(
      `INSERT INTO fichas(id,estado,versao,trabalho,atualizada,visivel,publicada)
      VALUES (?,'Por validar',1,?,?,?,?)`,
    ).run(id, json, data, visivel, data)
  }
  anotar(
    db,
    id,
    original ? 2 : 1,
    edicao ? 'arquivo histórico' : 'recolha automática',
    data,
    'Publicação automática',
  )
  return id
}

type Decisao = { acao: string; ficha?: Ficha; motivo?: string; conferido?: boolean }
const passos: Record<string, { de: Estado[]; para: Estado; evento: string }> = {
  guardar: {
    de: ['Rascunho', 'Rejeitada', 'Aprovada', 'Publicada', 'Retirada', 'Em revisão', 'Por validar'],
    para: 'Rascunho',
    evento: 'Edição',
  },
  rever: { de: ['Rascunho'], para: 'Em revisão', evento: 'Envio para revisão' },
  aprovar: { de: ['Em revisão'], para: 'Aprovada', evento: 'Aprovação' },
  rejeitar: { de: ['Em revisão'], para: 'Rejeitada', evento: 'Rejeição' },
  publicar: { de: ['Aprovada'], para: 'Publicada', evento: 'Publicação' },
  validar: { de: ['Por validar'], para: 'Publicada', evento: 'Validação editorial' },
  corrigir: {
    de: ['Por validar', 'Publicada', 'Rascunho', 'Aprovada', 'Rejeitada', 'Em revisão'],
    para: 'Publicada',
    evento: 'Correção validada e publicada',
  },
  retirar: { de: [], para: 'Retirada', evento: 'Retirada' },
}
export function alterar(db: Base, id: string, versao: number, autor: string, d: Decisao) {
  return transacao(db, () => {
    const r = obter(db, id)
    if (!r || r.versao !== versao)
      throw new ErroEditorial('A ficha já mudou. Volta a abri-la antes de continuar.')
    const passo = Object.hasOwn(passos, d.acao) ? passos[d.acao] : undefined
    if (!passo || !(d.acao === 'retirar' ? r.publicada : passo.de.includes(r.estado)))
      throw new ErroEditorial('Esta decisão não está disponível no estado atual.')
    if (d.acao === 'corrigir' && !r.publicada) throw new ErroEditorial('A notícia não está pública.')
    if (['aprovar', 'validar', 'corrigir'].includes(d.acao) && !d.conferido)
      throw new ErroEditorial('Confirma que verificaste as fontes e as recomendações.')
    const motivo = d.motivo?.trim() || ''
    if (['rejeitar', 'retirar'].includes(d.acao) && (!motivo || motivo.length > 700))
      throw new ErroEditorial('Indica um motivo interno com 1 a 700 caracteres.')
    const ficha = ['guardar', 'corrigir'].includes(d.acao) ? d.ficha : r.trabalho
    if (!ficha) throw new ErroEditorial('Não foi possível ler a notícia.')
    validar(ficha, ['rever', 'aprovar', 'publicar', 'validar', 'corrigir'].includes(d.acao))
    if (ficha.sancao && ['publicar', 'validar', 'corrigir'].includes(d.acao)) {
      const outra = fichaComProcesso(db, id, ficha.sancao, 'visivel')
      if (outra)
        throw new ErroEditorial(
          'O processo já consta da ficha de ' + outra.entidade + '. Atualiza a decisão na ficha de origem.',
        )
    }
    const data = new Date().toISOString()
    const json = JSON.stringify(ficha)
    if (d.acao === 'guardar' && !r.publicada) protegerEdicao(db, id, r.trabalho, ficha)
    db.prepare(
      `UPDATE fichas SET trabalho=?, estado=?, versao=versao+1, atualizada=?,
      visivel=CASE WHEN ? IN ('publicar','validar','corrigir') THEN ? WHEN ?='retirar' THEN NULL ELSE visivel END,
      publicada=CASE ? WHEN 'publicar' THEN ? WHEN 'retirar' THEN NULL ELSE publicada END
      WHERE id=?`,
    ).run(json, passo.para, data, d.acao, json, d.acao, d.acao, data, id)
    anotar(db, id, versao + 1, autor, data, passo.evento, motivo)
  })
}
