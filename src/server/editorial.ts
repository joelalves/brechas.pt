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
  return { ...r, trabalho: JSON.parse(r.trabalho) }
}
export function obter(db: Base, id: string) {
  const r = db.prepare(`SELECT ${campos} FROM fichas WHERE id = ?`).get(id)
  return r ? ler(r) : null
}
export function painel(db: Base) {
  return db.prepare(`SELECT ${campos} FROM fichas ORDER BY atualizada DESC,rowid DESC`).all().map(ler)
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
      `SELECT id,visivel,publicada FROM fichas WHERE visivel IS NOT NULL
    ORDER BY json_extract(visivel,'$.data') DESC, publicada DESC`,
    )
    .all()
    .map((r) => ({ ...JSON.parse(String(r.visivel)), id: r.id, publicada: r.publicada }))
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
  validar(f, false)
  const data = new Date().toISOString()
  const id = identificador(f.entidade) + '-' + randomUUID().slice(0, 8)
  return transacao(db, () => {
    db.prepare("INSERT INTO fichas(id,estado,versao,trabalho,atualizada) VALUES (?,'Rascunho',1,?,?)").run(
      id,
      JSON.stringify(f),
      data,
    )
    anotar(db, id, 1, autor, data, 'Criação')
    return id
  })
}
type Decisao = { acao: string; ficha?: Ficha; motivo?: string; conferido?: boolean }
const passos: Record<string, { de: Estado[]; para: Estado; evento: string }> = {
  guardar: {
    de: ['Rascunho', 'Rejeitada', 'Aprovada', 'Publicada', 'Retirada', 'Em revisão'],
    para: 'Rascunho',
    evento: 'Edição',
  },
  rever: { de: ['Rascunho'], para: 'Em revisão', evento: 'Envio para revisão' },
  aprovar: { de: ['Em revisão'], para: 'Aprovada', evento: 'Aprovação' },
  rejeitar: { de: ['Em revisão'], para: 'Rejeitada', evento: 'Rejeição' },
  publicar: { de: ['Aprovada'], para: 'Publicada', evento: 'Publicação' },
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
    if (d.acao === 'aprovar' && !d.conferido)
      throw new ErroEditorial('Confirma que verificaste as fontes e as recomendações.')
    const motivo = d.motivo?.trim() || ''
    if (['rejeitar', 'retirar'].includes(d.acao) && (!motivo || motivo.length > 700))
      throw new ErroEditorial('Indica um motivo interno com 1 a 700 caracteres.')
    const ficha = d.acao === 'guardar' ? d.ficha : r.trabalho
    if (!ficha) throw new ErroEditorial('Não foi possível ler a notícia.')
    validar(ficha, ['rever', 'aprovar', 'publicar'].includes(d.acao))
    const data = new Date().toISOString()
    const json = JSON.stringify(ficha)
    db.prepare(
      `UPDATE fichas SET trabalho=?, estado=?, versao=versao+1, atualizada=?,
      visivel=CASE ? WHEN 'publicar' THEN ? WHEN 'retirar' THEN NULL ELSE visivel END,
      publicada=CASE ? WHEN 'publicar' THEN ? WHEN 'retirar' THEN NULL ELSE publicada END
      WHERE id=?`,
    ).run(json, passo.para, data, d.acao, json, d.acao, data, id)
    anotar(db, id, versao + 1, autor, data, passo.evento, motivo)
  })
}
