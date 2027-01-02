import { associarPistas } from './associacoes-pistas.ts'
import { transacao, type Base } from './db.ts'
import { consultarLotes, filaConfigurada } from './grok-ponte.ts'
import { paginacao } from '../data/paginacao.ts'
import { interpretarGrok, prefixoGrok, type SinalGrok } from './grok-pistas.ts'
import { contarPistas, guardarPistas, idPublica, type Pista } from './pistas.ts'
import { preservarParecerGrok, recebidaGrok } from './prazo-grok.ts'
import type { LogPedido } from './logs.ts'

type Contexto = { dados: SinalGrok; execucao?: string; instante: number; primeiraRececao?: number }
function existe(db: Base, tabela: string) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(tabela)
}
function posicao(db: Base) {
  if (!existe(db, 'grok_cursor_v2')) return 0
  return Number(db.prepare('SELECT cursor FROM grok_cursor_v2 WHERE id=1').get()?.cursor ?? 0)
}

export function contextoGrok(db: Base, ids: string[]) {
  const mapa = new Map<string, Contexto>()
  if (!ids.length || !existe(db, 'grok_contexto_v2')) return mapa
  const ler = db.prepare('SELECT id,dados FROM grok_contexto_v2 WHERE id IN (SELECT value FROM json_each(?))')
  for (const r of ler.all(JSON.stringify(ids))) mapa.set(String(r.id), JSON.parse(String(r.dados)))
  return mapa
}

// Validar à data da receção. Uma indisponibilidade prolongada do agente não
// pode invalidar um bloco nem fazer saltar pistas recebidas entretanto.
export async function prepararFilaGrok(db: Base, log?: LogPedido, paginas = 3) {
  if (!filaConfigurada()) return
  const cursor = posicao(db)
  const pistas: Pista[] = []
  const contextos = new Map<string, Contexto>()
  let recebido = 0,
    proximo = cursor,
    mais = false
  try {
    // Limitar a duração por ronda. O resto fica guardado para a próxima.
    const limite = Date.now() + 10_000
    for (let i = 0; i < paginas && Date.now() < limite; i++) {
      const pagina = await consultarLotes(proximo)
      if (
        !Array.isArray(pagina.lotes) ||
        pagina.lotes.length > 24 ||
        pagina.proximo !== proximo + pagina.lotes.length ||
        typeof pagina.mais !== 'boolean' ||
        (pagina.mais && !pagina.lotes.length)
      )
        throw Error()
      for (const item of pagina.lotes) {
        if (!Number.isSafeInteger(item.instante) || item.instante > Date.now() + 30000) throw Error()
        const lote = interpretarGrok(
          {
            source: 'grok',
            status: 'success',
            dry_run: false,
            execution_id: item.execucao,
            total_leads: item.pistas.length,
            leads: item.pistas,
          },
          item.instante,
        )
        recebido += lote.total
        pistas.push(...lote.pistas)
        for (const dados of lote.dados.leads) {
          const id = idPublica(dados.sources[0].url)
          contextos.set(id, {
            dados,
            primeiraRececao: contextos.get(id)?.primeiraRececao ?? item.instante,
            instante: item.instante,
            execucao: lote.dados.execution_id ?? undefined,
          })
        }
      }
      proximo = pagina.proximo
      mais = pagina.mais
      if (!mais) break
    }
  } catch {
    log?.pistasGrok('indisponivel')
    return { estado: 'indisponivel' as const }
  }
  if (cursor === proximo) {
    log?.pistasGrok('concluida')
    return { estado: 'vazia' as const }
  }
  // Aplicar outra vez após um conflito de ETag sem repetir a consulta.
  // Pistas e cursor pertencem à mesma transação e à mesma imagem privada.
  function aplicar(destino: Base) {
    if (!filaConfigurada()) throw Error()
    return transacao(destino, () => {
      const antes = posicao(destino)
      if (antes < cursor) throw Error()
      if (antes >= proximo) return 0
      const novas = guardarPistas(
        destino,
        [{ id: 'grok', nome: 'Grok', lidas: recebido, selecionadas: [], falhou: false, pistas }],
        undefined,
        undefined,
        'apenas-inserir',
      )
      destino.exec(`CREATE TABLE IF NOT EXISTS grok_cursor_v2(id INTEGER PRIMARY KEY CHECK(id=1),cursor INTEGER NOT NULL) STRICT;
       CREATE TABLE IF NOT EXISTS grok_contexto_v2(id TEXT PRIMARY KEY REFERENCES pistas(id) ON DELETE CASCADE,
       dados TEXT NOT NULL CHECK(json_valid(dados))) STRICT, WITHOUT ROWID`)
      const guardar = destino.prepare(`INSERT INTO grok_contexto_v2(id,dados)
        SELECT id,? FROM triagem_pistas JOIN pistas USING(id) WHERE id=? AND canal='grok' AND motivo IS NULL AND arquivada=0
        ON CONFLICT(id) DO UPDATE SET dados=excluded.dados`)
      const atualizar = destino.prepare(`UPDATE pistas SET titulo=?,data=? WHERE id=? AND arquivada=0
          AND id IN (SELECT id FROM triagem_pistas WHERE canal='grok' AND motivo IS NULL)`)
      const limpar = existe(destino, 'verificacoes_grok')
        ? destino.prepare('DELETE FROM verificacoes_grok WHERE id=?')
        : undefined
      const ids = [...contextos.keys()]
      // Uma referência do RSS já na fila recebe o contexto completo do MCP.
      // Preservar arquivos, decisões editoriais e pistas de outros canais.
      destino
        .prepare(
          `UPDATE triagem_pistas SET canal='grok' WHERE canal='F67' AND motivo IS NULL
          AND id IN (SELECT value FROM json_each(?)) AND id IN (SELECT id FROM pistas WHERE arquivada=0)`,
        )
        .run(JSON.stringify(ids))
      const anteriores = contextoGrok(destino, ids)
      const invalidar = existe(destino, 'analise_pistas')
        ? destino.prepare('DELETE FROM analise_pistas WHERE id=?')
        : undefined
      preservarParecerGrok(destino, ids)
      for (const [id, c] of contextos) {
        // Manter a primeira receção também em bases anteriores a esta regra.
        const anterior = anteriores.get(id)
        const atual = anterior ? { ...c, primeiraRececao: recebidaGrok(anterior) } : c
        if (!guardar.run(JSON.stringify(atual), id).changes) continue
        const {
          pistas: [p],
        } = interpretarGrok(
          { source: 'grok', status: 'success', total_leads: 1, leads: [c.dados] },
          c.instante,
        )
        atualizar.run(p.titulo, p.data, id)
        if (JSON.stringify(anterior?.dados) !== JSON.stringify(c.dados)) invalidar?.run(id)
        limpar?.run(id)
      }
      associarPistas(destino, true)
      destino.prepare('INSERT OR REPLACE INTO grok_cursor_v2(id,cursor) VALUES (1,?)').run(proximo)
      log?.pistasGrok(mais ? 'parcial' : 'concluida', recebido, novas, recebido - novas)
      return novas
    })
  }
  return { estado: mais ? ('parcial' as const) : ('concluida' as const), aplicar }
}

// A fila do MCP é durável. O GET mostra a projeção na cópia do pedido.
// Só o POST com sessão e CSRF ou uma operação interna confirma a imagem.
export function resumoFilaGrok(db: Base) {
  const ultima = existe(db, 'verificacoes_grok')
    ? db.prepare('SELECT max(quando) AS data FROM verificacoes_grok').get()?.data
    : null
  const pendentes = contarPistas(db, true)
  const cursor = posicao(db)
  return { cursor, pendentes, versao: [cursor, pendentes, ultima].join('/') }
}

export async function atualizarFilaGrok(db: Base, log?: LogPedido) {
  const lote = await prepararFilaGrok(db, log)
  if (!lote) return
  const novas = lote.aplicar?.(db) ?? 0
  return { estado: lote.estado, alterada: !!lote.aplicar, novas, ...resumoFilaGrok(db) }
}

// A fila ativa nunca inclui estas linhas. O contexto preserva o texto e a
// referência mesmo quando o arquivo geral de pistas já compactou o lote.
export function arquivoPrazoGrok(db: Base, numero: string | null) {
  const filtro = ` FROM triagem_pistas t JOIN pistas p USING(id)
    JOIN grok_contexto_v2 c USING(id) JOIN verificacoes_grok v USING(id)
    WHERE t.canal='grok' AND t.motivo='prazoGrok' AND p.arquivada=1`
  const total =
    existe(db, 'grok_contexto_v2') && existe(db, 'verificacoes_grok')
      ? Number(db.prepare('SELECT count(*) AS n' + filtro).get()!.n)
      : 0
  const pagina = paginacao(total, numero, 25)
  const pistas: Pista[] = total
    ? db
        .prepare(
          `SELECT p.id,p.data,
    json_extract(c.dados,'$.dados.title') AS titulo,
    json_extract(c.dados,'$.dados.sources[0].url') AS fonte` +
            filtro +
            ' ORDER BY v.quando DESC,p.id LIMIT ? OFFSET ?',
        )
        .all(pagina.fim - pagina.inicio, pagina.inicio)
        .map((r) => ({
          id: String(r.id),
          titulo: prefixoGrok + String(r.titulo),
          data: String(r.data),
          fonte: String(r.fonte),
        }))
    : []
  return { pistas, pagina }
}
