import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { revisao, tamanho, simular } from './blob-simulado.mjs'

const host = 'brechas-test.example.org'
const origem = 'https://' + host
const segredo = randomUUID()
const pasta = new URL('../.vercel/output/functions/_render.func/', import.meta.url)
const config = JSON.parse(readFileSync(new URL('.vc-config.json', pasta), 'utf8'))

// Executa o ponto de entrada efetivamente empacotado para a Vercel.
registerHooks({
  resolve(nome, contexto, seguinte) {
    if (nome === '@vercel/blob')
      return { shortCircuit: true, url: new URL('./blob-simulado.mjs', import.meta.url).href }
    return seguinte(nome, contexto)
  },
})
delete process.env.BRECHAS_ORIGIN
delete process.env.BRECHAS_ADMIN_PASSWORD
delete process.env.BLOB_STORE_ID
delete process.env.BLOB_READ_WRITE_TOKEN
process.env.VERCEL_PROJECT_PRODUCTION_URL = host
process.env.VERCEL_ENV = 'production'
const { default: app } = await import(new URL(config.handler, pasta))
let cookie = '',
  csrf = ''
async function pedido(path, campos) {
  const headers = { host, 'x-forwarded-proto': 'https', 'x-forwarded-for': '192.0.2.1' }
  if (cookie) headers.cookie = cookie
  if (campos) headers.origin = origem
  const req = new Request(origem + path, {
    method: campos ? 'POST' : 'GET',
    headers,
    body: campos ? new URLSearchParams({ csrf, ...campos }) : undefined,
  })
  const res = await app.fetch(req)
  return { headers: res.headers, status: res.status, html: await res.text() }
}
const login = '/admin/entrar'
const entrar = () => pedido(login, { nome: 'editor', segredo })

test('função Astro da Vercel', async (t) => {
  await t.test('sem segredos, o site funciona em modo de demonstração e a edição fica fechada', async () => {
    assert.equal(config.runtime, 'nodejs24.x')
    const home = await pedido('/')
    assert.equal(home.status, 200)
    assert.match(home.html, /Demonstração de leitura/)
    assert.match(home.html, /Worten/)
    assert.match(home.headers.get('x-robots-tag'), /noindex/)
    assert.match((await pedido('/brecha/worten-2026-11-12')).html, /Para a organização/)
    assert.doesNotMatch((await pedido(login)).html, /name="segredo"/)
    assert.equal((await entrar()).status, 503)
    assert.equal(revisao(), 0)
  })
  process.env.BLOB_STORE_ID = 'store_teste'
  process.env.BRECHAS_ADMIN_PASSWORD = segredo
  await t.test('as pré-visualizações nunca tocam nos dados de produção', async () => {
    process.env.VERCEL_ENV = 'preview'
    simular('leitura')
    assert.match((await pedido('/')).html, /Demonstração de leitura/)
    assert.equal((await entrar()).status, 503)
    simular('')
    process.env.VERCEL_ENV = 'production'
  })
  let url, publica
  await t.test('primeira entrada em produção, armazenamento privado e seis rascunhos', async () => {
    const inicial = await pedido('/')
    assert.doesNotMatch(inicial.html, /Worten|Demonstração de leitura/)
    assert.match(inicial.html, /Ainda não há notícias publicadas/)
    assert.match(inicial.html, /href="\/verificar#apoio"/)
    assert.doesNotMatch(inicial.html, /name="q"/)
    assert.match((await pedido(login)).html, /name="segredo"/)
    const resp = await entrar()
    assert.equal(resp.status, 303)
    assert.ok(tamanho() > 0)
    const header = resp.headers.get('set-cookie')
    assert.ok(header?.includes('Secure') && header.includes('HttpOnly'))
    cookie = header.split(';')[0]
    const painel = await pedido('/admin')
    assert.equal(painel.status, 200)
    assert.match(painel.html, /Rascunho \(6\)/)
    csrf = painel.html.match(/name="csrf"\s+value="([a-f0-9]+)"/)?.[1]
    url = painel.html.match(/href="(\/admin\/worten-[a-f0-9]+)"/)?.[1]
    assert.ok(csrf && url)
    publica = url.replace('/admin/', '/brecha/')
    assert.equal((await pedido(publica)).status, 404)
  })
  await t.test('conflitos e falhas de persistência não são confirmados ao editor', async () => {
    const antes = revisao()
    simular('entre-leituras')
    assert.equal((await pedido(url, { acao: 'rever', versao: 1 })).status, 409)
    simular('concorrencia')
    assert.equal((await pedido(url, { acao: 'rever', versao: 1 })).status, 409)
    simular('escrita')
    assert.equal((await pedido(url, { acao: 'rever', versao: 1 })).status, 503)
    simular('leitura')
    const home = await pedido('/')
    assert.equal(home.status, 503)
    assert.doesNotMatch(home.html, /Worten/)
    simular('')
    assert.equal(revisao(), antes)
    assert.match((await pedido(url)).html, /Rascunho/)
  })
  await t.test('decisões conservadas entre pedidos e consulta pública só depois de publicar', async () => {
    assert.equal((await pedido(url, { acao: 'rever', versao: 1 })).status, 303)
    assert.equal((await pedido(url, { acao: 'aprovar', versao: 2, conferido: 'sim' })).status, 303)
    assert.equal((await pedido(publica)).status, 404)
    assert.equal((await pedido(url, { acao: 'publicar', versao: 3 })).status, 303)
    const antes = revisao()
    for (const path of ['/', '/entidades', publica]) {
      const r = await pedido(path)
      assert.equal(r.status, 200)
      assert.match(r.html, /Worten/)
      assert.doesNotMatch(r.html, /Dominios.pt|Histórico editorial|Rascunho/)
    }
    assert.equal(revisao(), antes)
    assert.equal((await pedido(url, { acao: 'retirar', versao: 4, motivo: 'Correção' })).status, 303)
    assert.equal((await pedido(publica)).status, 404)
  })
  await t.test('uma saída já gravada revoga a sessão mesmo que se perca a resposta da escrita', async () => {
    const antes = revisao()
    simular('resposta-perdida')
    assert.equal((await pedido('/admin/sair', {})).status, 303)
    simular('')
    assert.equal(revisao(), antes + 1)
    assert.equal((await pedido('/admin')).status, 302)
    const resp = await entrar()
    assert.equal(resp.status, 303)
    cookie = resp.headers.get('set-cookie').split(';')[0]
    assert.equal((await pedido('/admin')).status, 200)
  })
  await t.test(
    'a substituição da palavra-passe revoga sessões e a falta de configuração bloqueia a edição',
    async () => {
      process.env.BRECHAS_ADMIN_PASSWORD = randomUUID()
      assert.equal((await pedido('/admin')).status, 302)
      assert.equal((await entrar()).status, 401)
      delete process.env.BRECHAS_ADMIN_PASSWORD
      assert.equal((await entrar()).status, 503)
      assert.doesNotMatch((await pedido('/')).html, /Worten|Demonstração de leitura/)
    },
  )
})
