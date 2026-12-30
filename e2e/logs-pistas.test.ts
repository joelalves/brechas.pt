import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LogPedido } from '../src/server/logs.ts'
import type { Relatorio } from '../src/server/recolha.ts'

test('o resumo da recolha só regista contagens de pistas confirmadas, uma vez e sem dados privados', (t) => {
  const linhas: string[] = []
  for (const metodo of ['log', 'warn', 'error'] as const)
    t.mock.method(console, metodo, (linha: string) => linhas.push(linha))
  const emitir = (status: number, triagemPistas?: Relatorio['triagemPistas']) => {
    const log = new LogPedido('/api/recolher', 'POST')
    log.iniciarRecolha('horaria')
    log.integracao({
      iniciativa: 'horária',
      quando: new Date().toISOString(),
      fontes: [],
      publicadas: 0,
      iniciais: 0,
      repetidas: 0,
      pistas: 1,
      triagemPistas,
    })
    log.fase('escrita')
    log.concluir(status)
    log.concluir(status)
    return JSON.parse(linhas.at(-1)!)
  }
  const totais = {
    analisadas: 5,
    arquivadas: 4,
    pendentes: 1,
    associadas: 1,
    semEvidencia: 1,
    reabertas: 1,
    semNovidade: 1,
    irrelevantes: 1,
  }
  const interna = { ...totais, titulo: 'Título reservado', fonte: 'https://exemplo.invalid/privada' }
  const resumo = emitir(200, interna)
  assert.equal(resumo.pistas, 1)
  assert.deepEqual(resumo.triagemPistas, totais)
  assert.ok(!('triagemPistas' in emitir(409, interna)))
  assert.ok(!('triagemPistas' in emitir(503, interna)))
  assert.ok(!('triagemPistas' in emitir(200)))
  assert.ok(!('triagemPistas' in emitir(200, { ...interna, analisadas: -1 })))
  assert.equal(linhas.filter((linha) => linha.includes('triagemPistas')).length, 1)
  assert.doesNotMatch(linhas.join(' '), /reservado|privada|exemplo\.invalid/)
})
