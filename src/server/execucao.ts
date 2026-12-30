import { randomUUID } from 'node:crypto'
import { getContext } from '@vercel/oidc'
import type { Base } from './db.ts'
import type { LogPedido } from './logs.ts'
import { permitido } from './observacao.ts'
import { alteracoesConfirmadas, integrar, type Relatorio } from './recolha.ts'
import { concluida, preparar } from './ronda.ts'
import { abrirRecolha, Conflito, Indisponivel } from './vercel.ts'

const lisboa = new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'Europe/Lisbon',
  hour: '2-digit',
  hourCycle: 'h23',
})

// Aceitar atrasos dentro da hora agendada. A chave UTC é compatível com as rondas já gravadas.
export function horaAgendada(agora = new Date()) {
  const hora = Number(lisboa.format(agora))
  if (hora >= 7 && hora <= 23 && hora % 2 === 1) return agora.toISOString().slice(0, 13)
}

// Reserva curta, exclusiva da recolha. O editor continua livre para gravar a sua própria versão.
// O identificador impede que uma ronda atrasada publique ou liberte a reserva da sucessora.
const validade = 180_000
function reservar(db: Base, id: string, hora?: string) {
  if (hora && concluida(db, hora)) return 'já concluída'
  db.exec(`CREATE TABLE IF NOT EXISTS reserva_recolha (
    chave INTEGER PRIMARY KEY CHECK(chave=1), ronda TEXT NOT NULL, ate INTEGER NOT NULL
  ) STRICT`)
  const agora = Date.now()
  const r = db
    .prepare(
      `INSERT INTO reserva_recolha VALUES (1,?,?)
    ON CONFLICT(chave) DO UPDATE SET ronda=excluded.ronda, ate=excluded.ate
    WHERE reserva_recolha.ate <= ?`,
    )
    .run(id, agora + validade, agora)
  if (!r.changes) return 'em curso'
}

function exigirReserva(db: Base, id: string) {
  if (!db.prepare('SELECT 1 FROM reserva_recolha WHERE chave=1 AND ronda=? AND ate>?').get(id, Date.now()))
    throw new Conflito()
}

function libertar(db: Base, id: string) {
  return db.prepare('DELETE FROM reserva_recolha WHERE chave=1 AND ronda=?').run(id).changes
}

function verificar(db: Base, relatorio: Relatorio) {
  if (
    !relatorio.ronda ||
    !db
      .prepare("SELECT 1 FROM recolhas WHERE json_extract(relatorio,'$.ronda')=? LIMIT 1")
      .get(relatorio.ronda)
  )
    throw new Indisponivel()
  // Uma edição humana pode ter avançado a versão entre a escrita e a confirmação.
  const ficha = db.prepare(`SELECT 1 FROM fichas f JOIN historico h ON h.ficha=f.id
    WHERE f.id=? AND h.versao=? AND
    (f.versao>h.versao OR (f.versao=h.versao AND f.estado='Por validar'
      AND json_extract(f.visivel,'$.automatica')=1 AND json_remove(f.visivel,'$.automatica')=f.trabalho))`)
  for (const a of alteracoesConfirmadas(relatorio)) {
    if (!ficha.get(a.id, a.versao)) throw new Indisponivel()
  }
}

async function ler<T>(local: Base | undefined, acao: (db: Base) => Promise<T> | T, log?: LogPedido) {
  if (local) return acao(local)
  const leitura = await abrirRecolha(log)
  try {
    return await acao(leitura.db)
  } finally {
    leitura.db.close()
  }
}

// Repetir apenas a operação sobre a imagem privada em memória em caso de conflito de ETag.
// A consulta das fontes é executada uma única vez, fora deste ciclo.
async function imagem<T>(local: Base | undefined, acao: (db: Base) => T, log?: LogPedido, limpeza = false) {
  if (local) return acao(local)
  for (let tentativa = 0; ; tentativa++) {
    if (!limpeza) log?.fase('leitura')
    const edicao = await abrirRecolha(log)
    try {
      const resultado = acao(edicao.db)
      if (!limpeza) log?.fase('escrita')
      await edicao.confirmar()
      return resultado
    } catch (e) {
      if (!(e instanceof Conflito) || tentativa) throw e
    } finally {
      edicao.db.close()
    }
  }
}

function identidade() {
  if (!import.meta.env?.BRECHAS_VERCEL || process.env.VERCEL_ENV !== 'production') return
  // Só a identidade da invocação. Nunca procurar credenciais na CLI ou em ficheiros.
  return getContext().headers?.['x-vercel-oidc-token'] ?? process.env.VERCEL_OIDC_TOKEN
}

export async function executarRecolha(log?: LogPedido, hora?: string, local?: Base) {
  const iniciativa = hora ? 'horaria' : 'manual'
  log?.prepararRecolha(iniciativa)
  if (!permitido()) {
    log?.ignorarRecolha('pausa')
    return 'pausa' as const
  }
  const id = log?.id ?? randomUUID()
  const ignorar = await imagem(local, (db) => reservar(db, id, hora), log)
  if (ignorar) {
    log?.ignorarRecolha(ignorar === 'em curso' ? 'em_curso' : 'ja_concluida')
    return ignorar
  }
  let gravada = false
  try {
    log?.fase('leitura')
    const ronda = await ler(
      local,
      (db) => {
        exigirReserva(db, id)
        log?.iniciarRecolha(iniciativa)
        return preparar(db, id, hora, identidade())
      },
      log,
    )
    log?.contarFontes(ronda.resultados)
    const relatorio = await imagem(
      local,
      (db) => {
        log?.fase('integracao')
        exigirReserva(db, id)
        // Integrar pode acrescentar pistas. Não as duplicar ao repetir uma escrita.
        const resultados = ronda.resultados.map((canal) => ({ ...canal, pistas: canal.pistas?.slice() }))
        const r = integrar(db, resultados, hora ? 'horária' : 'manual', false, ronda)
        // No Blob, a mesma escrita condicional guarda o resultado e liberta a reserva.
        if (!libertar(db, id)) throw new Conflito()
        return r
      },
      log,
    )
    gravada = true
    await ler(local, (db) => verificar(db, relatorio), log)
    log?.integracao(relatorio)
    if (relatorio.fontes.every((f) => f.falhou)) log?.fase('fontes')
    return relatorio
  } finally {
    // Contabilizar também a limpeza sem substituir a fase da falha original.
    // Se o armazenamento falhar também na limpeza, o prazo limita o bloqueio.
    if (!gravada) await imagem(local, (db) => libertar(db, id), log, true).catch(() => {})
  }
}
