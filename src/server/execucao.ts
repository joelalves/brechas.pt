import { randomUUID } from 'node:crypto'
import { getContext } from '@vercel/oidc'
import type { Base } from './db.ts'
import type { LogPedido } from './logs.ts'
import { prepararFilaGrok } from './fila-grok.ts'
import { permitido } from './observacao.ts'
import { prepararMarcas } from './marcas.ts'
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

// A imagem e o ETag da reserva confirmada pertencem exclusivamente a esta ronda.
// Outra edição durante a leitura das fontes invalida o PUT condicional. Só se
// repete a aplicação das decisões sobre a cópia nova, sem consultar fontes ou IA.
function sessao(local?: Base, log?: LogPedido) {
  let edicao: Awaited<ReturnType<typeof abrirRecolha>> | undefined
  function fechar() {
    edicao?.db.close()
    edicao = undefined
  }
  async function copia() {
    return (edicao ??= await abrirRecolha(log))
  }
  async function abrir() {
    return local ?? (await copia()).db
  }
  async function gravar<T>(acao: (db: Base) => T, limpeza = false) {
    if (local) return acao(local)
    for (let tentativa = 0; ; tentativa++) {
      if (!limpeza) log?.fase('leitura')
      try {
        const atual = await copia()
        const resultado = acao(atual.db)
        if (!limpeza) log?.fase('escrita')
        await atual.confirmar()
        return resultado
      } catch (e) {
        fechar()
        if (!(e instanceof Conflito) || tentativa) throw e
      }
    }
  }
  return { abrir, gravar, fechar }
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
  const imagem = sessao(local, log)
  let reservada = false
  try {
    const ignorar = await imagem.gravar((db) => reservar(db, id, hora))
    if (ignorar) {
      log?.ignorarRecolha(ignorar === 'em curso' ? 'em_curso' : 'ja_concluida')
      return ignorar
    }
    reservada = true
    log?.fase('leitura')
    // Consultar sempre a fila antes de escolher as pistas, mesmo sem visitas ao painel.
    const filaGrok = await prepararFilaGrok(await imagem.abrir(), log, 12)
    if (filaGrok?.aplicar)
      await imagem.gravar((atual) => {
        exigirReserva(atual, id)
        filaGrok.aplicar(atual)
      })
    const db = await imagem.abrir()
    exigirReserva(db, id)
    log?.iniciarRecolha(iniciativa)
    const ronda = await preparar(db, id, hora, identidade())
    log?.contarFontes(ronda.resultados)
    if (ronda.verificacoesGrok) log?.reverGrok(ronda.verificacoesGrok.map((v) => v.estado))
    ronda.marcas = await prepararMarcas(db, ronda.resultados, Date.now(), {
      investigacao: ronda.investigacao,
    })
    const relatorio = await imagem.gravar((atual) => {
      log?.fase('integracao')
      exigirReserva(atual, id)
      // Integrar pode acrescentar pistas. Não as duplicar ao repetir uma escrita.
      const resultados = ronda.resultados.map((canal) => ({ ...canal, pistas: canal.pistas?.slice() }))
      const r = integrar(atual, resultados, hora ? 'horária' : 'manual', false, ronda)
      if (!libertar(atual, id)) throw new Conflito()
      return r
    })
    reservada = false
    // A confirmação exige sempre nova leitura independente do armazenamento.
    imagem.fechar()
    log?.fase('leitura')
    verificar(await imagem.abrir(), relatorio)
    log?.integracao(relatorio)
    if (relatorio.fontes.every((f) => f.falhou)) log?.fase('fontes')
    return relatorio
  } finally {
    imagem.fechar()
    // A limpeza usa uma imagem nova e preserva a fase original da falha.
    if (reservada) {
      await imagem.gravar((db) => libertar(db, id), true).catch(() => {})
      imagem.fechar()
    }
  }
}
