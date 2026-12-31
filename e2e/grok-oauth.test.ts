import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { atender } from '../scripts/grok-dev/servico.ts'
import type { Cofre, Estado } from '../scripts/grok-dev/estado.ts'
import {
  ambitoTeste,
  recursoTeste,
  assinar,
  clienteGrok,
  emissor,
  hash,
  portal,
  retorno,
} from '../src/server/grok-oauth.ts'
import { decidirGrok, prepararPedidoGrok, lerPedidoGrok, revogarOAuthGrok } from '../src/server/grok-ponte.ts'

const segredo = randomBytes(48).toString('base64url')
const chaves = { ponte: segredo, autenticacao: randomBytes(48).toString('base64url') }
const verificador = randomBytes(48).toString('base64url')
const parametros = {
  client_id: clienteGrok,
  response_type: 'code',
  redirect_uri: retorno,
  code_challenge_method: 'S256',
  code_challenge: hash(verificador),
  state: 'estado-' + randomBytes(16).toString('hex'),
  scope: ambitoTeste,
  resource: recursoTeste,
}
const memoria = () => {
  let atual: Estado | undefined,
    rev = 1
  return {
    async ler() {
      return atual
    },
    async versao() {
      return String(rev)
    },
    async guardar(valor: Estado, etag?: string) {
      if (etag && String(rev) !== etag) return false
      atual = valor
      rev++
      return true
    },
  } satisfies Cofre
}
const req = (bd: Cofre, url: string, init?: RequestInit) =>
  atender(new Request(emissor + url, init), chaves, bd)
const auth = (bd: Cofre, p: Record<string, string> = {}) =>
  req(bd, '/oauth/authorize?' + new URLSearchParams({ ...parametros, ...p }))
const trocar = (bd: Cofre, code: string, p: Record<string, string> = {}) =>
  req(bd, '/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: clienteGrok,
      grant_type: 'authorization_code',
      code_verifier: verificador,
      resource: recursoTeste,
      redirect_uri: retorno,
      ...p,
    }),
  })
const mcp = (bd: Cofre, token: string, simular = true) =>
  req(bd, '/mcp/teste', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'submeter_pistas_grok',
        arguments: { source: 'grok', status: 'no_results', total_leads: 0, leads: [], dry_run: simular },
      },
    }),
  })
async function aprovar(bd: Cofre, instante = Date.now()) {
  const body = JSON.stringify({
    instante,
    versao: 2,
    operacao: 'autorizar',
    cliente: clienteGrok,
    desafio: parametros.code_challenge,
    nonce: randomBytes(16).toString('hex'),
  })
  return req(bd, '/interno/decisao', {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json', 'x-decisao-grok': assinar(segredo, 'decisao:' + body) },
  })
}
test('Só /mcp/teste está ativo e exige OAuth com PKCE S256', async (t) => {
  t.mock.method(console, 'info', () => {})
  const bd = memoria()
  assert.equal((await req(bd, '/.well-known/oauth-authorization-server?ref=preview')).status, 200)
  assert.equal((await req(bd, '/mcp?access_token=invalid')).status, 400)
  for (const path of [
    '/mcp',
    '/mcp/pistas',
    '/mcp/grok',
    '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-protected-resource/mcp/pistas',
  ]) {
    assert.equal((await req(bd, path)).status, 404)
    if (path.startsWith('/mcp')) assert.equal((await req(bd, path, { method: 'POST' })).status, 404)
  }
  const protegido = await req(bd, '/mcp/teste?ref=preview', { method: 'POST' })
  assert.equal(protegido.status, 401)
  assert.match(protegido.headers.get('www-authenticate')!, /oauth-protected-resource\/mcp/)
  const meta = await (await req(bd, '/.well-known/oauth-authorization-server')).json()
  assert.deepEqual(meta.scopes_supported, [ambitoTeste])
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256'])
  assert.equal(meta.token_endpoint, emissor + '/oauth/token')
  assert.equal(
    (await (await req(bd, '/.well-known/oauth-protected-resource/mcp/teste')).json()).resource,
    recursoTeste,
  )
  const cimd = await auth(bd, { client_id: 'https://grok.com/oauth/mcp-client.json' })
  assert.equal(cimd.status, 302)
  assert.equal(new URL(cimd.headers.get('location')!).origin, portal)
  const recusados: Record<string, string>[] = [
    { client_id: 'outro' },
    { scope: 'leads:submit' },
    { scope: 'leads:simulate leads:test' },
    { resource: emissor + '/mcp' },
    { redirect_uri: retorno + 'extra' },
    { state: '' },
    { code_challenge_method: 'plain' },
    { resource: portal },
    { code_challenge: 'bad' },
    { request_uri: 'https://example.org' },
  ]
  for (const p of recusados) {
    const r = await auth(bd, p)
    assert.equal(r.status, 400)
    assert.equal(r.headers.get('location'), null)
  }
  assert.equal(
    (await req(bd, '/oauth/authorize?' + new URLSearchParams(parametros) + '&state=outro')).status,
    400,
  )
  assert.equal((await req(bd, '/interno/decisao', { method: 'POST', body: '{}' })).status, 403)
  assert.equal((await aprovar(bd, Date.now() - 40000)).status, 403)
  assert.equal(await bd.ler(), undefined)
  assert.equal((await mcp(bd, 'invalido')).status, 401)
  assert.equal((await req(bd, '/admin')).status, 404)
})
test('Consentimento da DEV, troca única concorrente, acesso limitado e revogação, sem segredos nos logs', async (t) => {
  const logs: string[] = []
  t.mock.method(console, 'info', (s: string) => logs.push(s))
  const bd = memoria()
  const anteriores = { ...process.env }
  t.after(() => {
    process.env = anteriores
  })
  process.env = {
    VERCEL_ENV: 'preview',
    VERCEL_GIT_COMMIT_REF: 'dev',
    VERCEL_BRANCH_URL: new URL(portal).host,
    BRECHAS_DEV_OAUTH_LINK: segredo,
    BRECHAS_DEV_EDICAO: 'test',
    BRECHAS_DEV_BLOB_STORE_ID: 'store_teste',
  }
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) =>
    atender(new Request(url, init), chaves, bd),
  )
  const r = await auth(bd)
  const p = prepararPedidoGrok(new URL(r.headers.get('location')!).searchParams)!
  assert.ok(lerPedidoGrok(p))
  assert.equal(lerPedidoGrok(p + 'x'), undefined)
  const destino = new URL(await decidirGrok(p, true))
  const code = destino.searchParams.get('code')!
  assert.equal(destino.searchParams.get('state'), parametros.state)
  assert.ok(code)
  const parametrosInvalidos: Record<string, string>[] = [
    { client_id: 'outro' },
    { redirect_uri: retorno + '?' },
    { scope: 'leads:submit' },
    { scope: 'leads:simulate leads:test' },
    { resource: emissor + '/mcp' },
    { resource: portal },
    { code_verifier: 'a'.repeat(43) },
    { code_verifier: 'x' },
    { grant_type: 'client_credentials' },
    { client_secret: 'x' },
  ]
  for (const parametro of parametrosInvalidos) assert.equal((await trocar(bd, code, parametro)).status, 400)
  const ambos = await Promise.all([trocar(bd, code), trocar(bd, code)])
  assert.deepEqual(ambos.map((x) => x.status).sort(), [200, 400])
  const acesso = await ambos.find((x) => x.ok)!.json()
  assert.equal(acesso.scope, ambitoTeste)
  assert.ok(acesso.refresh_token)
  assert.equal((await trocar(bd, code)).status, 400)
  const token = acesso.access_token
  const ok = await mcp(bd, token)
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).result.structuredContent.inserted, 0)
  assert.equal((await (await mcp(bd, token, false)).json()).result.structuredContent.inserted, 0)
  assert.equal((await mcp(bd, code)).status, 401)
  await revogarOAuthGrok()
  assert.equal((await mcp(bd, token)).status, 401)
  for (const s of [segredo, token, code, verificador, parametros.state, parametros.code_challenge])
    assert.ok(!logs.join('').includes(s))
})
test('O conector recusa códigos e acessos expirados e não confirma gravações falhadas', async (t) => {
  t.mock.method(console, 'info', () => {})
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const bd = memoria()
  const code = (await (await aprovar(bd)).json()).code
  assert.equal((await trocar({ ...bd, guardar: async () => false }, code)).status, 400)
  assert.equal(
    (
      await trocar(
        {
          ...bd,
          guardar: async () => {
            throw Error()
          },
        },
        code,
      )
    ).status,
    503,
  )
  t.mock.timers.tick(120000)
  assert.equal((await trocar(bd, code)).status, 400)
  const seguinte = (await (await aprovar(bd)).json()).code
  const token = (await (await trocar(bd, seguinte)).json()).access_token
  assert.equal((await mcp(bd, token)).status, 200)
  t.mock.timers.tick(3600000)
  assert.equal((await mcp(bd, token)).status, 401)
})

test('A fila exige consentimento próprio, vincula o recurso e limita a validade da renovação', async (t) => {
  const logs: string[] = []
  t.mock.method(console, 'info', (s: string) => logs.push(s))
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const anteriores = { ...process.env }
  t.after(() => {
    process.env = anteriores
  })
  process.env = {
    VERCEL_ENV: 'preview',
    VERCEL_GIT_COMMIT_REF: 'dev',
    VERCEL_BRANCH_URL: new URL(portal).host,
    BRECHAS_DEV_OAUTH_LINK: segredo,
    BRECHAS_DEV_EDICAO: 'test',
    BRECHAS_DEV_BLOB_STORE_ID: 'store_teste',
  }
  const bd = memoria()
  const destino = { resource: recursoTeste, scope: ambitoTeste }
  const alvo = '/mcp/teste'
  const meta = await (await req(bd, '/.well-known/oauth-protected-resource' + alvo)).json()
  assert.equal(meta.resource, recursoTeste)
  assert.deepEqual(meta.scopes_supported, [ambitoTeste])
  const desafio = await req(bd, alvo)
  assert.equal(desafio.status, 401)
  assert.match(desafio.headers.get('www-authenticate')!, /oauth-protected-resource\/mcp\/teste/)
  assert.equal((await auth(bd, { resource: emissor + '/mcp/pistas' })).status, 400)
  const listar = (token: string) =>
    req(bd, alvo, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'tools/list' }),
    })
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) =>
    atender(new Request(url, init), chaves, bd),
  )
  async function autorizar() {
    const inicio = await auth(bd, destino)
    assert.equal(inicio.status, 302)
    const cookie = prepararPedidoGrok(new URL(inicio.headers.get('location')!).searchParams)!
    assert.equal(lerPedidoGrok(cookie)?.cliente, clienteGrok)
    const fim = new URL(await decidirGrok(cookie, true))
    const code = fim.searchParams.get('code')!
    assert.equal((await trocar(bd, code, { resource: emissor + '/mcp' })).status, 400)
    const r = await trocar(bd, code, destino)
    assert.equal(r.status, 200)
    return r.json()
  }
  const renovar = (refresh_token: string, p: Record<string, string> = {}) =>
    req(bd, '/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: clienteGrok,
        refresh_token,
        grant_type: 'refresh_token',
        ...destino,
        ...p,
      }),
    })
  const a = await autorizar()
  assert.equal(a.scope, ambitoTeste)
  assert.equal(
    (
      await req(bd, '/interno/fila-dev', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + a.access_token },
      })
    ).status,
    403,
  )
  assert.ok(a.refresh_token)
  assert.equal((await mcp(bd, a.access_token)).status, 200)
  const ferramenta = (await (await listar(a.access_token)).json()).result.tools[0]
  assert.equal(ferramenta.annotations.readOnlyHint, false)
  assert.equal(ferramenta.inputSchema.properties.dry_run.default, true)
  assert.equal((await renovar(a.refresh_token, { scope: 'leads:simulate' })).status, 400)
  assert.equal((await renovar(a.refresh_token, { resource: emissor + '/mcp' })).status, 400)
  assert.equal(
    (await renovar(a.refresh_token, { client_id: 'https://grok.com/oauth/mcp-client.json' })).status,
    400,
  )
  t.mock.timers.tick(7200000)
  assert.equal((await listar(a.access_token)).status, 401)
  const b = await (await renovar(a.refresh_token)).json()
  assert.ok(b.access_token && b.refresh_token && b.refresh_token !== a.refresh_token)
  assert.equal((await listar(b.access_token)).status, 200)
  assert.equal((await renovar(a.refresh_token)).status, 400)
  assert.equal((await listar(b.access_token)).status, 401)
  const c = await autorizar()
  assert.equal((await renovar(b.refresh_token)).status, 400)
  assert.equal((await listar(c.access_token)).status, 200)
  await revogarOAuthGrok()
  assert.equal((await renovar(c.refresh_token)).status, 400)
  const d = await autorizar()
  t.mock.timers.tick(29 * 86400000)
  const e = await (await renovar(d.refresh_token)).json()
  assert.ok(e.refresh_token)
  t.mock.timers.tick(86400000)
  assert.equal((await renovar(e.refresh_token)).status, 400)
  for (const s of [a.refresh_token, b.refresh_token, a.access_token, c.access_token, segredo])
    assert.ok(!logs.join('').includes(s))
})

test('A consulta do ensaio recusa acessos públicos, GET e tokens do conector', async () => {
  const bd = memoria()
  assert.equal((await req(bd, '/interno/prontidao-teste')).status, 404)
  assert.equal((await req(bd, '/interno/consulta-teste')).status, 405)
  const r = await req(bd, '/interno/consulta-teste', {
    method: 'POST',
    headers: { authorization: 'Bearer teste' },
  })
  assert.equal(r.status, 403)
  assert.equal(r.headers.get('cache-control'), 'private, no-store')
  assert.equal(await r.text(), '')
})

test('A chave do MCP é obrigatória, distinta da ponte e nunca serve como credencial do cliente', async (t) => {
  const logs: string[] = []
  t.mock.method(console, 'info', (s: string) => logs.push(s))
  const bd = memoria()
  const listar = (token: string, autenticacao = chaves.autenticacao, mais: Record<string, string> = {}) =>
    atender(
      new Request(recursoTeste, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...mais },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      }),
      { ponte: segredo, autenticacao },
      bd,
    )
  const code = (await (await aprovar(bd)).json()).code
  const campos = {
    grant_type: 'authorization_code',
    code,
    client_id: clienteGrok,
    code_verifier: verificador,
    redirect_uri: retorno,
    resource: recursoTeste,
  }
  const outra = randomBytes(48).toString('base64url')
  const trocarCom = (params: Record<string, string>, autenticacao: string) =>
    atender(
      new Request(emissor + '/oauth/token', { method: 'POST', body: new URLSearchParams(params) }),
      { ponte: segredo, autenticacao },
      bd,
    )
  assert.equal((await trocarCom(campos, outra)).status, 400)
  const acesso = await (await trocar(bd, code)).json()
  const token = acesso.access_token
  assert.ok(token && acesso.refresh_token)
  for (const invalida of ['', segredo, 'curta']) {
    assert.equal((await listar(token, invalida)).status, 503)
    assert.equal((await trocarCom(campos, invalida)).status, 503)
  }
  assert.equal((await listar(token, outra)).status, 401)
  const renovacao = {
    grant_type: 'refresh_token',
    client_id: clienteGrok,
    refresh_token: acesso.refresh_token,
  }
  assert.equal((await trocarCom(renovacao, outra)).status, 400)
  assert.equal((await listar(chaves.autenticacao)).status, 401)
  assert.equal((await listar(segredo)).status, 401)
  assert.equal((await listar(token, chaves.autenticacao, { 'x-api-key': chaves.autenticacao })).status, 401)
  assert.equal((await req(bd, '/mcp/teste?api_key=invalida')).status, 400)
  assert.equal((await listar(token)).status, 200)
  assert.equal((await trocarCom(renovacao, chaves.autenticacao)).status, 200)
  for (const v of [chaves.autenticacao, segredo, outra, code, token, acesso.refresh_token])
    assert.ok(!logs.join('').includes(v) && !JSON.stringify(await bd.ler()).includes(v))
})

test('Só a ligação anterior ainda válida migra na primeira renovação, sem prolongar o consentimento', async (t) => {
  t.mock.method(console, 'info', () => {})
  const agora = Date.parse('2026-12-31T13:50:00Z')
  t.mock.timers.enable({ apis: ['Date'], now: agora })
  const bd = memoria()
  const n = randomBytes(32).toString('base64url')
  const acesso = n + '.' + assinar(segredo, 'fila-v2:acesso:' + n)
  const familia = randomBytes(16).toString('base64url')
  const nonce = familia + '.' + randomBytes(32).toString('base64url')
  const anterior = nonce + '.' + assinar(segredo, 'renovacao-v2:' + nonce)
  const limite = agora + 30 * 86400000
  const estado: Estado = {
    tipo: 'acesso',
    expira: agora + 3600000,
    resumo: hash(acesso),
    renovacao: { familia, limite, cliente: clienteGrok, resumo: hash(anterior) },
  }
  const renovar = (refresh_token: string) =>
    req(bd, '/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token,
        client_id: clienteGrok,
        resource: recursoTeste,
        scope: ambitoTeste,
      }),
    })
  assert.equal((await mcp(bd, acesso)).status, 401)
  await bd.guardar({ ...estado, renovacao: { ...estado.renovacao, versao: 3 } })
  assert.equal((await mcp(bd, acesso)).status, 401)
  assert.equal((await renovar(anterior)).status, 400)
  await bd.guardar(estado)
  assert.equal((await mcp(bd, acesso)).status, 200)
  t.mock.timers.tick(3600000)
  assert.equal((await mcp(bd, acesso)).status, 401)
  const nova = await (await renovar(anterior)).json()
  assert.ok(nova.access_token && nova.refresh_token)
  const gravado = await bd.ler()
  assert.ok(gravado?.tipo === 'acesso')
  assert.equal(gravado.renovacao.versao, 3)
  assert.equal(gravado.renovacao.limite, limite)
  assert.equal((await mcp(bd, nova.access_token)).status, 200)
  assert.equal((await mcp(bd, acesso)).status, 401)
  assert.equal((await renovar(anterior)).status, 400)
  assert.equal((await mcp(bd, nova.access_token)).status, 401)
  assert.equal((await renovar(nova.refresh_token)).status, 400)
  t.mock.timers.tick(31 * 86400000)
  await bd.guardar({
    ...estado,
    expira: Date.now() + 3600000,
    renovacao: { ...estado.renovacao, limite: Date.now() + 86400000 },
  })
  assert.equal((await mcp(bd, acesso)).status, 401)
  assert.equal((await renovar(anterior)).status, 400)
})
