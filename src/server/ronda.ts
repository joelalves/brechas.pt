import { isDeepStrictEqual } from 'node:util'
import { chaveProcesso } from '../data/sancoes.ts'
import { ErroEditorial, type Ficha } from '../data/registro.ts'
import type { Base } from './db.ts'
import { obter, painel, publicadas } from './editorial.ts'
import { observar, type Leitura } from './observacao.ts'
import { enriquecer, resumo, type Revisao } from './provas.ts'

export type Ronda = Awaited<ReturnType<typeof observar>> & { hora?: string; inicio: string; id: string }
const existe = (db: Base, nome: string) =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(nome)

export function concluida(db: Base, hora: string) {
  return (
    existe(db, 'recolhas') &&
    !!db.prepare("SELECT 1 FROM recolhas WHERE json_extract(relatorio,'$.hora')=? LIMIT 1").get(hora)
  )
}
export async function preparar(db: Base, id: string, hora?: string): Promise<Ronda> {
  const inicio = new Date().toISOString()
  const cache = new Map<string, Leitura>()
  if (hora && existe(db, 'leituras_agente')) {
    for (const linha of db.prepare('SELECT dados FROM leituras_agente').all()) {
      const l: Leitura = JSON.parse(String(linha.dados))
      cache.set(l.chave, l)
    }
  }
  // Uma edição privada não pode fornecer nomes, URLs ou texto ao leitor.
  const abertas = painel(db).filter((r) => !!r.publicada && ['Publicada', 'Por validar'].includes(r.estado))
  const visiveis = new Map(publicadas(db).map((f) => [f.id, f]))
  const registos = abertas.filter((r) => {
    const f = visiveis.get(r.id)
    if (!f) return false
    const { id, publicada, revista, automatica, ...publica } = f
    return isDeepStrictEqual(r.trabalho, publica)
  })
  return { id, hora, inicio, ...(await observar(registos, cache)) }
}

// Chamadas exclusivamente dentro da transação do relatório e dos índices de origens.
export function guardarLeituras(db: Base, ronda: Ronda) {
  if (!ronda.hora) return
  db.exec(
    'CREATE TABLE IF NOT EXISTS leituras_agente (chave TEXT PRIMARY KEY, dia TEXT NOT NULL, dados TEXT NOT NULL) STRICT',
  )
  const guardar = db.prepare('INSERT OR REPLACE INTO leituras_agente VALUES (?,?,?)')
  for (const l of ronda.leituras) guardar.run(l.chave, l.dia, JSON.stringify(l))
  db.exec(
    "DELETE FROM leituras_agente WHERE dia < date('now','-31 days') OR chave NOT IN (SELECT chave FROM leituras_agente ORDER BY dia DESC, rowid DESC LIMIT 400)",
  )
}

export function aplicar(db: Base, rev: Revisao, ronda: Ronda) {
  const r = obter(db, rev.id)
  if (
    !r?.publicada ||
    r.trabalho.emInvestigacao ||
    r.versao !== rev.versao ||
    !['Publicada', 'Por validar'].includes(r.estado) ||
    !rev.provas.length ||
    rev.provas.some((p) => p.id !== r.id || p.versao !== r.versao)
  )
    return false
  const atual = db.prepare('SELECT visivel,trabalho FROM fichas WHERE id=?').get(r.id)
  if (!atual?.visivel) return false
  const { automatica, ...visivel } = JSON.parse(String(atual.visivel))
  if (!isDeepStrictEqual(visivel, JSON.parse(String(atual.trabalho)))) return false
  if (
    rev.sancao &&
    painel(db).some(
      (x) =>
        x.id !== rev.id &&
        x.trabalho.sancao &&
        chaveProcesso(x.trabalho.sancao) === chaveProcesso(rev.sancao!),
    )
  )
    return false
  const agora = new Date().toISOString()
  const dia = new Date(agora).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' })
  const campos = [
    ...(rev.dados.length ? ['dados'] : []),
    ...(rev.medidas.length ? ['resposta'] : []),
    ...(rev.confirmar ? ['certeza'] : []),
    ...(rev.sancao ? ['sancao'] : []),
  ]
  if (!campos.length) return false
  const chave = resumo(
    JSON.stringify([
      r.id,
      [...rev.dados].sort(),
      rev.medidas,
      rev.confirmar,
      rev.sancao?.processo,
      rev.sancao?.valor,
      rev.sancao?.estado,
      rev.provas.map((p) => [p.url, p.data]).sort(),
    ]),
  )
  db.exec(`CREATE TABLE IF NOT EXISTS revisoes_automaticas (
    ficha TEXT NOT NULL REFERENCES fichas(id), versao INTEGER NOT NULL,
    anterior TEXT NOT NULL CHECK(json_valid(anterior)), publicada TEXT NOT NULL,
    atualizada TEXT NOT NULL, estado TEXT NOT NULL, PRIMARY KEY(ficha,versao)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS provas_agente (
    chave TEXT PRIMARY KEY, ficha TEXT NOT NULL REFERENCES fichas(id), versao INTEGER NOT NULL,
    ronda TEXT NOT NULL, consultada TEXT NOT NULL, campos TEXT NOT NULL, fontes TEXT NOT NULL
  ) STRICT`)
  if (db.prepare('SELECT 1 FROM provas_agente WHERE chave=?').get(chave)) return false
  let nova: Ficha
  try {
    nova = enriquecer(r.trabalho, rev, dia)
  } catch (e) {
    if (e instanceof ErroEditorial) return false
    throw e
  }
  const original = JSON.stringify({ ...r.trabalho, ...(automatica ? { automatica: true } : {}) })
  db.prepare(
    'INSERT INTO revisoes_automaticas (ficha,versao,anterior,publicada,atualizada,estado) VALUES(?,?,?,?,?,?)',
  ).run(r.id, r.versao, original, r.publicada, r.atualizada, r.estado)
  const resultado = db
    .prepare(
      `UPDATE fichas SET estado='Por validar', versao=versao+1, trabalho=?, visivel=?, atualizada=?
    WHERE id=? AND versao=? AND estado IN ('Publicada','Por validar') AND visivel=?`,
    )
    .run(
      JSON.stringify(nova),
      JSON.stringify({ ...nova, automatica: true }),
      agora,
      r.id,
      r.versao,
      String(atual.visivel),
    )
  if (!resultado.changes) throw new Error('Conflito de edição')
  const urls = rev.provas.map((p) => ({ url: p.url, canal: p.canal, data: p.data }))
  db.prepare('INSERT INTO provas_agente VALUES (?,?,?,?,?,?,?)').run(
    chave,
    r.id,
    r.versao + 1,
    ronda.id,
    ronda.inicio,
    JSON.stringify(campos),
    JSON.stringify(urls),
  )
  db.prepare('INSERT INTO historico(ficha,versao,autor,instante,acao,motivo) VALUES (?,?,?,?,?,?)').run(
    r.id,
    r.versao + 1,
    'agente editorial',
    agora,
    'Atualização automática',
    'Campos revistos — ' +
      campos.join(', ') +
      '. Fontes — ' +
      rev.provas.map((p) => p.canal).join(', ') +
      '. Ronda ' +
      ronda.id +
      '.',
  )
  return true
}
export function anteriores(db: Base, id: string) {
  const lista = new Map<number, { ficha: Ficha; estado: string; atualizada: string }>()
  if (existe(db, 'revisoes_automaticas')) {
    for (const r of db
      .prepare(
        'SELECT versao,anterior,estado,atualizada FROM revisoes_automaticas WHERE ficha=? ORDER BY versao DESC LIMIT 20',
      )
      .all(id)) {
      lista.set(Number(r.versao) + 1, {
        ficha: JSON.parse(String(r.anterior)),
        estado: String(r.estado),
        atualizada: String(r.atualizada),
      })
    }
  }
  return lista
}
