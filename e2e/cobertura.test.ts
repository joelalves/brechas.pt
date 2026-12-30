import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { fontesAtivas, observar } from '../src/server/observacao.ts'
import { abrir } from '../src/server/db.ts'
import { integrar } from '../src/server/recolha.ts'
import { preparar, concluida } from '../src/server/ronda.ts'

// O teste simula cinco índices de notícias genéricos. O TC exige uma tabela de decisões.
const fontes = fontesAtivas()
  .filter((f) => f.id !== 'F31')
  .filter((f) => f.formato === 'Web' && f.tipo === 'Oficial' && f.grupo !== 'Internacional')
  .filter((f, i, lista) => lista.findIndex((x) => new URL(x.url).hostname === new URL(f.url).hostname) === i)
  .slice(0, 5)
const agora = Date.now()
function rede(t: TestContext, totais: number[]) {
  const pedidos: string[] = []
  const simultaneos = new Set<string>()
  let pico = 0
  t.mock.method(globalThis, 'fetch', async (u: string, op: RequestInit) => {
    const i = fontes.findIndex((f) => f.url === u)
    if (i >= 0) {
      const links = Array.from(
        { length: totais[i] || 0 },
        (_, j) => '<a href="/noticias/ocorrencia-' + j + '">Incidente de segurança em Portugal</a>',
      )
      // O primeiro artigo ocupa vários lugares no índice, por exemplo, na manchete e no menu.
      return new Response('<a href="/ajuda">Ajuda</a>' + (links[0] ?? '').repeat(8) + links.join(''))
    }
    if (!u.includes('/noticias/ocorrencia-')) return new Response(null, { status: 503 })
    pedidos.push(u)
    const host = new URL(u).hostname
    assert.equal(op.redirect, 'manual')
    assert.ok(!simultaneos.has(host))
    simultaneos.add(host)
    pico = Math.max(pico, simultaneos.size)
    await new Promise((resolve) => setImmediate(resolve))
    simultaneos.delete(host)
    return new Response(
      '<article><h1>Incidente de segurança</h1><p>Texto editorial sem campos que permitam confirmar uma ocorrência.</p></article>',
    )
  })
  return { pedidos, pico: () => pico }
}

test('abre os 71 artigos únicos sem esgotar o lote nos destaques repetidos', async (t) => {
  const { pedidos, pico } = rede(t, [16, 16, 16, 16, 7])
  const r = await observar([], new Map(), agora, fontes)
  assert.equal(new Set(pedidos).size, 71)
  assert.equal(pedidos.length, 71)
  assert.equal(r.leituras.length, 71)
  assert.ok(pico() > 1 && pico() <= 8)
  assert.ok(r.resultados.every((r) => !r.incompletas))
})

test('intercala domínios e retoma artigos adiados mesmo depois de saírem dos índices', async (t) => {
  const totais = [120, 1, 1, 1, 1]
  const { pedidos } = rede(t, totais)
  const a = await observar([], new Map(), agora, fontes)
  assert.equal(pedidos.length, 96)
  assert.equal(new Set(pedidos.map((u) => new URL(u).hostname)).size, 5)
  assert.equal(a.fila.length, 28)
  assert.equal(a.leituras.length, 96)
  const cache = new Map(a.leituras.map((c) => [c.chave, c]))
  totais.fill(0)
  const ignorar = await observar([], cache, agora, fontes.slice(1), { fila: a.fila })
  assert.equal(ignorar.fila.length, 0)
  await observar([], cache, agora + 8 * 86400000, fontes, { fila: a.fila })
  await observar([], cache, agora, [{ ...fontes[0], url: fontes[0].url + 'outro/' }], { fila: a.fila })
  assert.equal(pedidos.length, 96)
  const b = await observar([], cache, agora, fontes, { fila: a.fila })
  assert.equal(b.fila.length, 0)
  assert.equal(pedidos.length, 124)
  assert.equal(new Set(pedidos).size, 124)
})

test('recolha manual partilha leituras e adiamentos sem concluir a hora agendada', async (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const totais = [107, 0, 0, 0, 0]
  const { pedidos } = rede(t, totais)
  const manual = await preparar(db, 'manual')
  integrar(db, manual.resultados, 'manual', false, manual)
  const hora = manual.inicio.slice(0, 13)
  assert.equal(concluida(db, hora), false)
  assert.equal(pedidos.length, 96)
  totais[0] = 5
  const cron = await preparar(db, 'auto', hora)
  integrar(db, cron.resultados, 'horária', false, cron)
  assert.equal(concluida(db, hora), true)
  assert.equal(pedidos.length, 107)
  assert.equal(new Set(pedidos).size, 107)
  assert.equal(cron.fila?.length, 0)
  assert.ok(!Buffer.from(db.serialize()).includes('Texto editorial sem campos'))
})

test('suspende o domínio que responde 429, sem interromper os restantes ou marcar o artigo como lido', async (t) => {
  const [a, b] = fontes
  const indices = [a.url, b.url]
  let tentativas = 0
  t.mock.method(globalThis, 'fetch', async (u: string) => {
    if (indices.includes(u))
      return new Response(
        '<a href="/noticias/primeira">Incidente de segurança</a><a href="/noticias/segunda">Incidente de segurança</a>',
      )
    if (new URL(u).hostname === new URL(a.url).hostname) {
      tentativas++
      return new Response(null, { status: 429 })
    }
    return new Response(
      '<article><p>Texto editorial sem campos que permitam confirmar uma ocorrência.</p></article>',
    )
  })
  const r = await observar([], new Map(), agora, [a, b])
  assert.equal(tentativas, 1)
  assert.equal(r.leituras.filter((l) => !l.retomarEm).length, 2)
  assert.deepEqual(
    r.leituras.filter((l) => l.retomarEm).map((l) => l.retomarEm),
    [agora + 2 * 3600000],
  )
  assert.equal(r.fila.length, 2)
  assert.ok(r.fila.every((x) => x.canal === a.id))
})
