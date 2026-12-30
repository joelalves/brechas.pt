import assert from 'node:assert/strict'
import { test } from 'node:test'
import { abrir } from '../src/server/db.ts'
import { executarRecolha, horaAgendada } from '../src/server/execucao.ts'
import { Conflito } from '../src/server/vercel.ts'

test('nove janelas de Lisboa, incluindo atrasos e os dias de mudança da hora', () => {
  for (const [dia, desvio] of [
    ['2026-12-30', 0],
    ['2027-03-28', 1],
    ['2027-07-14', 1],
    ['2027-10-31', 0],
  ] as const) {
    for (const minutos of ['00:00', '59:59']) {
      const janelas: number[] = []
      for (let h = 0; h < 24; h++) {
        const utc = dia + 'T' + String(h).padStart(2, '0')
        const chave = horaAgendada(new Date(utc + ':' + minutos + 'Z'))
        if (!chave) continue
        assert.equal(chave, utc)
        janelas.push(h + desvio)
      }
      assert.deepEqual(janelas, [7, 9, 11, 13, 15, 17, 19, 21, 23])
    }
  }
})

test('uma ronda atrasada não guarda resultados nem liberta a reserva da sucessora', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-30T09:00:00Z') })
  const db = abrir(':memory:')
  let mudou = false
  t.mock.method(globalThis, 'fetch', async () => {
    if (!mudou) {
      db.prepare("UPDATE reserva_recolha SET ronda='sucessora'").run()
      mudou = true
    }
    return new Response(null, { status: 503 })
  })
  try {
    await assert.rejects(executarRecolha(undefined, undefined, db), Conflito)
    assert.equal(mudou, true)
    assert.equal(db.prepare('SELECT ronda FROM reserva_recolha').get()?.ronda, 'sucessora')
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name='recolhas'").get(), undefined)
    assert.equal(await executarRecolha(undefined, horaAgendada(), db), 'em curso')
  } finally {
    db.close()
  }
})

test('uma reserva expirada é recuperada e uma janela concluída não consulta fontes de novo', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-30T09:00:00Z') })
  const db = abrir(':memory:')
  const ler = t.mock.method(globalThis, 'fetch', async () => new Response('<rss><channel></channel></rss>'))
  try {
    const hora = horaAgendada()
    const relatorio = await executarRecolha(undefined, hora, db)
    assert.ok(typeof relatorio !== 'string' && relatorio.ronda && relatorio.publicadas > 0)
    const n = ler.mock.callCount()
    assert.ok(n > 0)
    assert.equal(db.prepare('SELECT ronda FROM reserva_recolha').get(), undefined)
    assert.equal(await executarRecolha(undefined, hora, db), 'já concluída')
    assert.equal(ler.mock.callCount(), n)
    db.prepare('INSERT INTO reserva_recolha VALUES (1,?,?)').run('abandonada', Date.now() - 1)
    const manual = await executarRecolha(undefined, undefined, db)
    assert.ok(typeof manual !== 'string' && manual.ronda !== relatorio.ronda && manual.publicadas === 0)
    assert.ok(ler.mock.callCount() > n)
    assert.equal(db.prepare('SELECT ronda FROM reserva_recolha').get(), undefined)
  } finally {
    db.close()
  }
})
