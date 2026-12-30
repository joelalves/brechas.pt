import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test, type TestContext } from 'node:test'
import { abrir } from '../src/server/db.ts'
import { capacidadeBlob, LIMITE_BLOB } from '../src/server/limite-blob.ts'
import { LogPedido } from '../src/server/logs.ts'

// Os testes de concorrência exercitam o executor real com uma cópia privada em memória.
const simulador = new URL('./blob-simulado.mjs', import.meta.url).href
registerHooks({
  resolve(nome, contexto, seguinte) {
    if (nome === '@vercel/blob') return { shortCircuit: true, url: simulador }
    return seguinte(nome, contexto)
  },
})
const blob = await import(simulador)
const { abrirRecolha, Indisponivel } = await import('../src/server/vercel.ts')
const { executarRecolha } = await import('../src/server/execucao.ts')

function preparar(t: TestContext, tamanho = 0) {
  process.env.VERCEL_ENV = 'production'
  process.env.BLOB_STORE_ID = 'store_teste'
  delete process.env.BLOB_READ_WRITE_TOKEN
  const db = abrir(':memory:')
  db.exec('CREATE TABLE teste (valor BLOB)')
  db.prepare('INSERT INTO teste VALUES(zeroblob(?))').run(tamanho)
  const restaurar = blob.substituirExternamente(db.serialize())
  db.close()
  const linhas: string[] = []
  for (const metodo of ['log', 'warn', 'error'] as const) {
    t.mock.method(console, metodo, (linha: string) => linhas.push(linha))
  }
  t.after(() => {
    blob.simular('')
    restaurar()
  })
  return { linhas, resumo: () => JSON.parse(linhas.at(-1)!) }
}

test('ocupação da base avisa a partir do limiar exato sem arredondar para cima', () => {
  let anterior
  for (const [percentagem, aviso] of [
    [60, 'aviso_60'],
    [75, 'analisar_75'],
    [85, 'preparar_migracao_85'],
    [95, 'critico_95'],
  ] as const) {
    const bytes = Math.ceil((percentagem * LIMITE_BLOB) / 100)
    assert.equal(capacidadeBlob(bytes - 1).alerta, anterior)
    assert.equal(capacidadeBlob(bytes).alerta, aviso)
    anterior = aviso
  }
  assert.equal(capacidadeBlob(LIMITE_BLOB).alerta, 'critico_95')
  assert.equal(capacidadeBlob(LIMITE_BLOB + 1).alerta, 'limite_excedido')
})

test('avisa numa escrita próxima de 8 MiB e recusa exceder o limite sem perder a versão anterior', async (t) => {
  const { linhas, resumo } = preparar(t, Math.ceil(LIMITE_BLOB * 0.95))
  const log = new LogPedido('/admin', 'POST')
  const edicao = await abrirRecolha(log)
  try {
    edicao.db.exec("INSERT INTO teste VALUES('texto reservado')")
    await edicao.confirmar()
    const versao = blob.revisao()
    await edicao.confirmar()
    assert.equal(blob.revisao(), versao)
    log.concluir(303)
    assert.equal(resumo().nivel, 'warning')
    assert.equal(resumo().blob.alerta, 'critico_95')
    assert.equal(resumo().blob.gravacoes, 1)
    const rejeitado = new LogPedido('/admin', 'POST')
    const grande = await abrirRecolha(rejeitado)
    try {
      grande.db.exec('INSERT INTO teste VALUES(zeroblob(524288))')
      await assert.rejects(grande.confirmar(), Indisponivel)
      rejeitado.concluir(503)
      assert.equal(resumo().blob.alerta, 'limite_excedido')
      assert.equal(resumo().blob.tamanho_bytes, blob.tamanho())
      assert.ok(resumo().blob.recusado_bytes > LIMITE_BLOB)
      assert.equal(resumo().blob.gravacoes, 0)
      assert.equal(blob.revisao(), versao)
      assert.doesNotMatch(linhas.join(' '), /texto reservado|store_teste|leitura-/)
    } finally {
      grande.db.close()
    }
  } finally {
    edicao.db.close()
  }
})

test('uma edição concorrente é preservada sem voltar a consultar as fontes', async (t) => {
  const { resumo } = preparar(t)
  let edicao: Promise<void> | undefined
  let pedidos = 0
  t.mock.method(globalThis, 'fetch', async () => {
    pedidos++
    edicao ??= (async () => {
      const e = await abrirRecolha()
      try {
        e.db.exec("INSERT INTO teste VALUES('edição humana')")
        await e.confirmar()
      } finally {
        e.db.close()
      }
    })()
    await edicao
    return new Response('<rss><channel></channel></rss>')
  })
  const log = new LogPedido('/api/recolher', 'POST')
  const hora = '2026-12-30T09'
  const antes = blob.revisao()
  const resultado = await executarRecolha(log, hora)
  assert.ok(typeof resultado !== 'string' && resultado.ronda)
  log.concluir(200)
  assert.equal(resumo().gravacao, 'confirmada')
  assert.equal(blob.revisao(), antes + 3)
  assert.ok(pedidos > 0)
  assert.equal(pedidos, resumo().ligacoes.pedidos)
  const total = pedidos
  assert.equal(await executarRecolha(undefined, hora), 'já concluída')
  assert.equal(pedidos, total)
  const leitura = await abrirRecolha()
  try {
    assert.ok(leitura.db.prepare("SELECT 1 FROM teste WHERE valor='edição humana'").get())
    assert.equal(leitura.db.prepare('SELECT count(*) n FROM recolhas').get()?.n, 1)
  } finally {
    leitura.db.close()
  }
})

test('uma resposta perdida exige reler o Blob e a confirmação final continua independente', async (t) => {
  const { resumo } = preparar(t)
  const a = blob.descargas()
  blob.simular('resposta-perdida')
  t.mock.method(globalThis, 'fetch', async () => new Response('<rss><channel></channel></rss>'))
  const log = new LogPedido('/api/recolher', 'POST')
  await executarRecolha(log, '2026-12-30T09')
  log.concluir(200)
  assert.equal(resumo().gravacao, 'confirmada')
  assert.equal(resumo().blob.gravacoes, 2)
  assert.equal(blob.descargas() - a, 4)
})

test('uma falha na releitura omite o balanço e a repetição da hora não grava de novo', async (t) => {
  const { resumo } = preparar(t)
  const hora = '2026-12-30T09'
  t.mock.method(globalThis, 'fetch', async () => {
    blob.simular('leitura')
    return new Response('<rss><channel></channel></rss>')
  })
  const log = new LogPedido('/api/recolher', 'POST')
  await assert.rejects(executarRecolha(log, hora))
  log.concluir(503)
  assert.equal(resumo().gravacao, 'nao_confirmada')
  assert.equal(resumo().blob.gravacoes, 2)
  assert.ok(!('publicadas' in resumo()))
  const v = blob.revisao()
  blob.simular('')
  assert.equal(await executarRecolha(undefined, hora), 'já concluída')
  assert.equal(blob.revisao(), v)
})

test('uma troca de armazenamento invalida a cópia privada em curso', async (t) => {
  preparar(t)
  const e = await abrirRecolha()
  try {
    e.db.exec('INSERT INTO teste VALUES(NULL)')
    process.env.BLOB_STORE_ID = 'outra'
    const v = blob.revisao()
    await assert.rejects(e.confirmar(), Indisponivel)
    assert.equal(blob.revisao(), v)
  } finally {
    e.db.close()
  }
})
