import { arquivo, edicao } from './arquivo.ts'
import { aplicarRevisoes } from './atualizacao-20261230.ts'
import { amostra } from '../../scripts/amostra.ts'
import { identificador, validar, type Ficha } from '../data/registro.ts'
import { transacao, type Base } from './db.ts'
import { painel, publicarAutomaticamente } from './editorial.ts'
import { guardarPistas, referencia } from './pistas.ts'
import { aplicar, guardarLeituras, type Ronda } from './ronda.ts'
import { pistaPublica } from './provas.ts'
import { fonteConsultada, porDominio, contar, type Dominio } from './ligacoes.ts'
import type { Resultado } from './fontes.ts'

export interface Relatorio {
  quando: string
  iniciativa: 'manual' | 'diária' | 'horária'
  hora?: string
  dominios?: Dominio[]
  ronda?: string
  atualizadas?: number
  pendentes?: number
  fontes: {
    nome: string
    lidas: number
    selecionadas: number
    pistas?: number
    falhou: boolean
    incompletas?: number
    inalterada?: boolean
    id?: string
  }[]
  pistas?: number
  publicadas: number
  iniciais: number
  historicas?: number
  repetidas: number
}

function chave(link: string) {
  const externa = referencia(link)
  if (externa) return externa.id
  const u = new URL(link)
  const id = u.hostname === 'www.rtp.pt' && u.pathname.match(/_([a-z]\d+)$/i)?.[1]
  return u.hostname.replace(/^www\./, '') + (id ? '/' + id : u.pathname.replace(/\/+$/, ''))
}
function proximas(a: Ficha, b: Ficha) {
  return (
    identificador(a.entidade) === identificador(b.entidade) &&
    Math.abs(Date.parse(a.data) - Date.parse(b.data)) <= 30 * 86400000
  )
}

// Importação única por edição, sob a mesma transação da recolha ou da migração.
// Uma correspondência também protege uma ficha já retirada, editada ou em preparação.
function importarArquivo(db: Base) {
  db.exec('CREATE TABLE IF NOT EXISTS edicoes (edicao TEXT PRIMARY KEY) STRICT')
  if (!db.prepare('INSERT OR IGNORE INTO edicoes(edicao) VALUES (?)').run(edicao).changes) return 0
  const registar = db.prepare('INSERT OR IGNORE INTO origens(chave,ficha) VALUES (?,?)')
  const conhecida = db.prepare('SELECT ficha FROM origens WHERE chave=?')
  const existe = db.prepare(`SELECT id FROM fichas WHERE id = ?
    OR (json_extract(trabalho, '$.entidade') = ?
      AND abs(julianday(json_extract(trabalho, '$.data')) - julianday(?)) <= 30)
    OR EXISTS (SELECT 1 FROM json_each(trabalho, '$.fontes') WHERE value IN (SELECT value FROM json_each(?)))
    LIMIT 1`)
  let total = 0
  for (const f of arquivo) {
    const urls = f.fontes.map(chave)
    const anterior =
      urls.map((url) => conhecida.get(url)?.ficha).find(Boolean) ??
      existe.get(identificador(f.entidade) + '-' + f.data, f.entidade, f.data, JSON.stringify(f.fontes))?.id
    const id = anterior ?? publicarAutomaticamente(db, f, undefined, edicao)!
    if (!anterior) total++
    for (const url of urls) registar.run(url, id)
  }
  aplicarRevisoes(db, edicao)
  return total
}

// Bases da versão anterior já passaram pela primeira recolha. Numa leitura da
// Vercel a migração é preparada na cópia em memória. Só uma operação de escrita autenticada persiste o resultado.
export function atualizarArquivo(db: Base) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='origens'").get()) return 0
  return transacao(db, () => importarArquivo(db))
}

export function relatorios(db: Base): Relatorio[] {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='recolhas'").get()) return []
  return db
    .prepare('SELECT relatorio FROM recolhas ORDER BY id DESC LIMIT 10')
    .all()
    .map((r) => JSON.parse(String(r.relatorio)))
}

export function integrar(
  db: Base,
  resultados: Resultado[],
  iniciativa: Relatorio['iniciativa'],
  apenasPistas = false,
  contexto?: Ronda | Pick<Ronda, 'id'>,
): Relatorio {
  const ronda = contexto && 'revisoes' in contexto ? contexto : undefined
  // Recalcular em cada tentativa. Um conflito no Blob não pode duplicar os contadores.
  const dominios = porDominio(resultados)
  const relatorio: Relatorio = {
    ...(dominios.size ? { dominios: [...dominios.values()] } : {}),
    quando: new Date().toISOString(),
    iniciativa,
    ...(contexto ? { ronda: contexto.id } : {}),
    ...(ronda ? { hora: ronda.hora, atualizadas: 0, pendentes: 0 } : {}),
    fontes: resultados
      .filter(fonteConsultada)
      .map(({ nome, lidas, selecionadas, falhou, pistas, incompletas, id, inalterada }) => ({
        id,
        incompletas,
        inalterada,
        nome,
        lidas,
        selecionadas: selecionadas.length,
        pistas: pistas?.length,
        falhou,
      })),
    publicadas: 0,
    iniciais: 0,
    repetidas: 0,
  }
  return transacao(db, () => {
    // A migração também se aplica a bases já existentes no Blob.
    db.exec('CREATE TABLE IF NOT EXISTS recolhas (id INTEGER PRIMARY KEY, relatorio TEXT NOT NULL) STRICT')
    if (!apenasPistas) {
      db.exec(
        'CREATE TABLE IF NOT EXISTS origens (chave TEXT PRIMARY KEY, ficha TEXT NOT NULL REFERENCES fichas(id)) STRICT',
      )
      relatorio.historicas = importarArquivo(db)
      relatorio.publicadas += relatorio.historicas
      const inserir = db.prepare('INSERT OR IGNORE INTO origens(chave,ficha) VALUES (?,?)')
      const fonte = db.prepare('SELECT ficha FROM origens WHERE chave=?')
      const existentes = painel(db)
      const mapa = existentes.map((r) => ({ id: r.id, f: r.trabalho }))
      for (const r of existentes) {
        for (const url of r.trabalho.fontes) inserir.run(chave(url), r.id)
        // Apenas as seis fichas fornecidas pelo projeto, com texto e autoria originais.
        if (
          r.versao === 1 &&
          r.estado === 'Rascunho' &&
          amostra.some((f) => JSON.stringify(f) === JSON.stringify(r.trabalho)) &&
          publicarAutomaticamente(db, r.trabalho, r)
        ) {
          relatorio.iniciais++
          relatorio.publicadas++
        }
      }
      const novas: Ficha[] = []
      for (const canal of resultados) {
        if (canal.falhou) continue
        for (const f of canal.selecionadas) {
          validar(f)
          const urls = f.fontes.map(chave)
          const conhecida =
            urls.map((url) => fonte.get(url)?.ficha).find(Boolean) ?? mapa.find((a) => proximas(a.f, f))?.id
          if (conhecida) {
            relatorio.repetidas++
            contar(dominios, 'repetidas', f.fontes)
            for (const url of urls) inserir.run(url, conhecida)
            continue
          }
          const conjunto = novas.find(
            (a) => proximas(a, f) || a.fontes.some((url) => urls.includes(chave(url))),
          )
          if (conjunto) {
            relatorio.repetidas++
            contar(dominios, 'repetidas', f.fontes)
            conjunto.fontes = [...new Set([...conjunto.fontes, ...f.fontes])].slice(0, 8)
          } else novas.push({ ...f })
        }
      }
      for (const f of novas) {
        const id = publicarAutomaticamente(db, f)!
        contar(dominios, 'publicadas', f.fontes)
        for (const url of f.fontes) inserir.run(chave(url), id)
        relatorio.publicadas++
      }
    }
    if (ronda) {
      guardarLeituras(db, ronda)
      for (const rev of ronda.revisoes) {
        const associada = db.prepare('SELECT ficha FROM origens WHERE chave=?')
        const conflito = rev.provas.some((p) => {
          const anterior = associada.get(chave(p.url))?.ficha
          return anterior && anterior !== rev.id
        })
        if (!conflito && aplicar(db, rev, ronda)) {
          relatorio.atualizadas!++
          contar(
            dominios,
            'atualizadas',
            rev.provas.map((p) => p.url),
          )
          for (const p of rev.provas)
            db.prepare('INSERT OR IGNORE INTO origens(chave,ficha) VALUES (?,?)').run(chave(p.url), rev.id)
        } else {
          relatorio.pendentes!++
          contar(
            dominios,
            'pendentes',
            rev.provas.map((p) => p.url),
          )
          const p = rev.provas[0]
          const canal = resultados.find((r) => r.id === p.canal)
          if (canal)
            (canal.pistas ??= []).push(
              pistaPublica(p.url, p.data, 'Rever atualização pendente · ' + p.entidade),
            )
        }
      }
    }
    relatorio.pistas = guardarPistas(db, resultados, (r, p) => {
      // O agregador pode indicar um endereço que a aplicação nunca contactou.
      const indice = r.movimentos?.find((m) => 'operacao' in m && m.operacao === 'indice')
      const host = indice?.dominio ?? (URL.canParse(p.fonte) ? new URL(p.fonte).hostname : '')
      const d = dominios.get(host)
      if (d) d.alteracoes.pistas++
    })
    if (relatorio.fontes.every((f) => f.falhou)) delete relatorio.hora
    db.prepare('INSERT INTO recolhas(relatorio) VALUES(?)').run(JSON.stringify(relatorio))
    db.exec('DELETE FROM recolhas WHERE id NOT IN (SELECT id FROM recolhas ORDER BY id DESC LIMIT 30)')
    return relatorio
  })
}
