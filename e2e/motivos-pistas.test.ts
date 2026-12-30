import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from '../src/server/db.ts'
import { LogPedido } from '../src/server/logs.ts'
import {
  arquivarPista,
  concluirPistas,
  guardarPistas,
  type PlanoPistas,
  type TriagemPistas,
} from '../src/server/pistas.ts'
import { pistaPublica } from '../src/server/provas.ts'
import { integrar, relatorios } from '../src/server/recolha.ts'

const contagens = { revisao_editorial: 1, aguarda_confirmacao: 1, fonte_indisponivel: 1, adiada: 1 }

test('o histórico distingue os motivos de pendência após o arquivo automático e manual', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const pistas = Array.from({ length: 6 }, (_, i) =>
    pistaPublica('https://exemplo.invalid/privada/' + i, '2026-12-19', 'Título reservado'),
  )
  const canal = { id: 'F66', nome: 'Canal de teste', falhou: false, selecionadas: [], lidas: 6, pistas }
  guardarPistas(db, [canal])
  const ids = pistas.map((p) => p.id)
  const triagem: PlanoPistas = {
    analisadas: new Set(ids.slice(0, 2)),
    emLeitura: new Set(ids),
    irrelevantes: new Set([ids[4]]),
    semNovidade: new Map(),
    motivos: new Map([
      [ids[0], 'revisao_editorial'],
      [ids[1], 'aguarda_confirmacao'],
      [ids[2], 'fonte_indisponivel'],
      [ids[3], 'adiada'],
      [ids[4], 'adiada'],
      [ids[5], 'revisao_editorial'],
    ]),
  }
  assert.ok(arquivarPista(db, ids[5]))
  const ronda = {
    id: 'teste',
    inicio: new Date().toISOString(),
    leituras: [],
    revisoes: [],
    resultados: [canal],
    triagem,
  }
  const r = integrar(db, ronda.resultados, 'manual', false, ronda)
  assert.equal(r.triagemPistas?.arquivadas, 1)
  assert.equal(r.triagemPistas?.analisadas, 3)
  assert.equal(r.triagemPistas?.pendentes, 4)
  assert.deepEqual(r.triagemPistas?.motivos, contagens)
  const historico = relatorios(db)
  assert.deepEqual(historico[0].triagemPistas?.motivos, contagens)
  assert.doesNotMatch(JSON.stringify(historico), /privada|reservado|pt-[0-9a-f]{32}/)
  const semMapa = concluirPistas(db, { ...triagem, motivos: undefined }, 'anterior')
  assert.equal(semMapa.pendentes, 4)
  assert.ok(!('motivos' in semMapa))
  const semCausa = concluirPistas(db, { ...triagem, motivos: new Map() }, 'rever')
  assert.equal(semCausa.motivos?.revisao_editorial, 4)
})

test('apenas os quatro contadores válidos e confirmados chegam aos logs', (t) => {
  const linhas: string[] = []
  for (const metodo of ['log', 'warn', 'error'] as const) {
    t.mock.method(console, metodo, (linha: string) => linhas.push(linha))
  }
  const emitir = (motivos: TriagemPistas['motivos'], status = 303) => {
    const log = new LogPedido('/admin', 'POST')
    log.iniciarRecolha('manual')
    log.integracao({
      iniciativa: 'manual',
      quando: new Date().toISOString(),
      fontes: [],
      publicadas: 0,
      iniciais: 0,
      repetidas: 0,
      triagemPistas: {
        analisadas: 2,
        arquivadas: 0,
        pendentes: 4,
        associadas: 0,
        semNovidade: 0,
        irrelevantes: 0,
        motivos,
      },
    })
    log.fase('escrita')
    log.concluir(status)
    return JSON.parse(linhas.at(-1)!).triagemPistas
  }
  const internos = { ...contagens, privado: 'https://exemplo.invalid/segredo' }
  assert.deepEqual(emitir(internos).motivos, contagens)
  assert.equal(emitir(internos, 409), undefined)
  assert.equal(emitir({ ...contagens, adiada: 2 }).motivos, undefined)
  assert.equal(emitir({ ...contagens, adiada: -1, revisao_editorial: 3 }).motivos, undefined)
  assert.doesNotMatch(linhas.join(' '), /privado|segredo|exemplo\.invalid/)
})
