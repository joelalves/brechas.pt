import { amostra } from '../../scripts/amostra.ts'
import { identificador, validar, type Ficha } from '../data/registro.ts'
import { transacao, type Base } from './db.ts'
import { painel, publicarAutomaticamente } from './editorial.ts'
import type { Resultado } from './fontes.ts'

export interface Relatorio {
  quando: string
  iniciativa: 'manual' | 'diária'
  fontes: { nome: string; lidas: number; selecionadas: number; falhou: boolean }[]
  publicadas: number
  iniciais: number
  repetidas: number
}

function chave(link: string) {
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

export function relatorios(db: Base): Relatorio[] {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='recolhas'").get()) return []
  return db
    .prepare('SELECT relatorio FROM recolhas ORDER BY id DESC LIMIT 10')
    .all()
    .map((r) => JSON.parse(String(r.relatorio)))
}

export function integrar(db: Base, resultados: Resultado[], iniciativa: Relatorio['iniciativa']): Relatorio {
  const relatorio: Relatorio = {
    quando: new Date().toISOString(),
    iniciativa,
    fontes: resultados.map(({ nome, lidas, selecionadas, falhou }) => ({
      nome,
      lidas,
      selecionadas: selecionadas.length,
      falhou,
    })),
    publicadas: 0,
    iniciais: 0,
    repetidas: 0,
  }
  return transacao(db, () => {
    // A migração também se aplica a bases já existentes no Blob.
    db.exec(`
      CREATE TABLE IF NOT EXISTS recolhas (id INTEGER PRIMARY KEY, relatorio TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS origens (chave TEXT PRIMARY KEY, ficha TEXT NOT NULL REFERENCES fichas(id)) STRICT;
    `)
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
          for (const url of urls) inserir.run(url, conhecida)
          continue
        }
        const conjunto = novas.find(
          (a) => proximas(a, f) || a.fontes.some((url) => urls.includes(chave(url))),
        )
        if (conjunto) {
          relatorio.repetidas++
          conjunto.fontes = [...new Set([...conjunto.fontes, ...f.fontes])].slice(0, 8)
        } else novas.push({ ...f })
      }
    }
    for (const f of novas) {
      const id = publicarAutomaticamente(db, f)!
      for (const url of f.fontes) inserir.run(chave(url), id)
      relatorio.publicadas++
    }
    db.prepare('INSERT INTO recolhas(relatorio) VALUES(?)').run(JSON.stringify(relatorio))
    db.exec('DELETE FROM recolhas WHERE id NOT IN (SELECT id FROM recolhas ORDER BY id DESC LIMIT 30)')
    return relatorio
  })
}
