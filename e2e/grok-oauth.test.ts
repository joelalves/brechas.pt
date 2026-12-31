import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { atender } from '../scripts/grok-dev/servico.ts'
import type { Cofre, Estado } from '../scripts/grok-dev/estado.ts'
import {
  ambito,
  ambitoPistas,
  ambitoTeste,
  recursoTeste,
  recursoPistas,
  assinar,
  clienteGrok,
  emissor,
  hash,
  portal,
  recurso,
  retorno,
} from '../src/server/grok-oauth.ts'
import { decidirGrok, prepararPedidoGrok, lerPedidoGrok, revogarOAuthGrok } from '../src/server/grok-ponte.ts'

const segredo = randomBytes(48).toString('base64url')
const verificador = randomBytes(48).toString('base64url')
const parametros = {
  client_id: clienteGrok,
  response_type: 'code',
  redirect_uri: retorno,
  code_challenge_method: 'S256',
  code_challenge: hash(verificador),
  state: 'estado-' + randomBytes(16).toString('hex'),
  scope: ambito,
  resource: recurso,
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
  atender(new Request(emissor + url, init), segredo, bd)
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
      resource: recurso,
      redirect_uri: retorno,
      ...p,
    }),
  })
const mcp = (bd: Cofre, token: string, simular = true) =>
  req(bd, '/mcp', {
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
test('O recurso original só anuncia simulação e exige OAuth com PKCE S256', async (t) => {
  t.mock.method(console, 'info', () => {})
  const bd = memoria()
  assert.equal((await req(bd, '/.well-known/oauth-authorization-server?ref=preview')).status, 200)
  assert.equal((await req(bd, '/mcp?access_token=invalid')).status, 400)
  const protegido = await req(bd, '/mcp?ref=preview', { method: 'POST' })
  assert.equal(protegido.status, 401)
  assert.match(protegido.headers.get('www-authenticate')!, /oauth-protected-resource\/mcp/)
  const meta = await (await req(bd, '/.well-known/oauth-authorization-server')).json()
  assert.deepEqual(meta.scopes_supported, [ambito, ambitoPistas, ambitoTeste])
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256'])
  assert.equal(meta.token_endpoint, emissor + '/oauth/token')
  assert.equal((await (await req(bd, '/.well-known/oauth-protected-resource/mcp')).json()).resource, recurso)
  const cimd = await auth(bd, { client_id: 'https://grok.com/oauth/mcp-client.json' })
  assert.equal(cimd.status, 302)
  assert.equal(new URL(cimd.headers.get('location')!).origin, portal)
  const recusados: Record<string, string>[] = [
    { client_id: 'outro' },
    { scope: 'leads:submit' },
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
    atender(new Request(url, init), segredo, bd),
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
  assert.equal(acesso.scope, ambito)
  assert.equal(acesso.refresh_token, undefined)
  assert.equal((await trocar(bd, code)).status, 400)
  const token = acesso.access_token
  const ok = await mcp(bd, token)
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).result.structuredContent.inserted, 0)
  assert.equal((await (await mcp(bd, token, false)).json()).result.isError, true)
  assert.equal((await mcp(bd, code)).status, 401)
  await revogarOAuthGrok()
  assert.equal((await mcp(bd, token)).status, 401)
  for (const s of [segredo, token, code, verificador, parametros.state, parametros.code_challenge])
    assert.ok(!logs.join('').includes(s))
})
test('O simulador recusa códigos e acessos expirados e não confirma gravações falhadas', async (t) => {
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
  const destino = { resource: recursoPistas, scope: ambitoPistas }
  const alvo = '/mcp/pistas'
  const meta = await (await req(bd, '/.well-known/oauth-protected-resource' + alvo)).json()
  assert.equal(meta.resource, recursoPistas)
  assert.deepEqual(meta.scopes_supported, [ambitoPistas])
  const desafio = await req(bd, alvo)
  assert.equal(desafio.status, 401)
  assert.match(desafio.headers.get('www-authenticate')!, /oauth-protected-resource\/mcp\/pistas/)
  assert.equal((await auth(bd, { resource: recursoPistas })).status, 400)
  const listar = (token: string) =>
    req(bd, alvo, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'tools/list' }),
    })
  const simulacao = await (await trocar(bd, (await (await aprovar(bd)).json()).code)).json()
  assert.equal((await listar(simulacao.access_token)).status, 401)
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) =>
    atender(new Request(url, init), segredo, bd),
  )
  async function autorizar() {
    const inicio = await auth(bd, destino)
    assert.equal(inicio.status, 302)
    const cookie = prepararPedidoGrok(new URL(inicio.headers.get('location')!).searchParams)!
    assert.equal(lerPedidoGrok(cookie)?.escrita, true)
    const fim = new URL(await decidirGrok(cookie, true))
    const code = fim.searchParams.get('code')!
    assert.equal((await trocar(bd, code)).status, 400)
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
  assert.equal(a.scope, ambitoPistas)
  assert.equal(
    (await req(bd, '/mcp/teste', { headers: { authorization: 'Bearer ' + a.access_token } })).status,
    401,
  )
  assert.ok(a.refresh_token)
  assert.equal((await mcp(bd, a.access_token)).status, 401)
  const ferramenta = (await (await listar(a.access_token)).json()).result.tools[0]
  assert.equal(ferramenta.annotations.readOnlyHint, false)
  assert.equal(ferramenta.inputSchema.properties.dry_run.default, true)
  assert.equal((await renovar(a.refresh_token, { scope: ambito })).status, 400)
  assert.equal((await renovar(a.refresh_token, { resource: recurso })).status, 400)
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

test('O ensaio exige consentimento independente e não concede acesso à fila ou renovação', async (t) => {
  t.mock.method(console, 'info', () => {})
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
  assert.match((await req(bd, alvo)).headers.get('www-authenticate')!, /oauth-protected-resource\/mcp\/teste/)
  for (const scope of [ambito, ambitoPistas])
    assert.equal((await auth(bd, { resource: recursoTeste, scope })).status, 400)
  const listar = (token: string, path = alvo) =>
    req(bd, path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'tools/list' }),
    })
  const simulacao = await (await trocar(bd, (await (await aprovar(bd)).json()).code)).json()
  assert.equal((await listar(simulacao.access_token)).status, 401)
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) =>
    atender(new Request(url, init), segredo, bd),
  )
  const inicio = await auth(bd, destino)
  const cookie = prepararPedidoGrok(new URL(inicio.headers.get('location')!).searchParams)!
  assert.equal(lerPedidoGrok(cookie)?.teste, true)
  assert.equal(lerPedidoGrok(cookie)?.escrita, false)
  const fim = new URL(await decidirGrok(cookie, true))
  const code = fim.searchParams.get('code')!
  assert.equal((await trocar(bd, code)).status, 400)
  assert.equal((await trocar(bd, code, { resource: recursoPistas, scope: ambitoPistas })).status, 400)
  const a = await (await trocar(bd, code, destino)).json()
  assert.equal(a.scope, ambitoTeste)
  assert.equal(a.expires_in, 3600)
  assert.equal(a.refresh_token, undefined)
  const estado = await bd.ler()
  assert.ok(estado?.tipo === 'acesso' && estado.ensaio?.match(/^[0-9a-f]{32}$/))
  assert.equal((await listar(a.access_token, '/mcp/pistas')).status, 401)
  assert.equal((await mcp(bd, a.access_token)).status, 401)
  const f = (await (await listar(a.access_token)).json()).result.tools[0]
  assert.equal(f.name, 'submeter_pistas_grok')
  assert.match(f.description, /base de teste/)
  assert.equal(f.inputSchema.properties.dry_run.default, true)
  t.mock.timers.tick(3600000)
  assert.equal((await listar(a.access_token)).status, 401)
})

test('A lista de âmbitos descoberta pelo Grok é limitada pelo recurso e pelo consentimento', async (t) => {
  const logs: string[] = []
  t.mock.method(console, 'info', (s: string) => logs.push(s))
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
  const cliente = 'https://grok.com/oauth/mcp-client.json'
  const scopes = (
    await (await req(bd, '/.well-known/oauth-authorization-server')).json()
  ).scopes_supported.join(' ')
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) =>
    atender(new Request(url, init), segredo, bd),
  )
  for (const [resource, scope] of [
    [recurso, ambito],
    [recursoTeste, ambitoTeste],
    [recursoPistas, ambitoPistas],
  ]) {
    const inicio = await auth(bd, { client_id: cliente, resource, scope: scopes })
    assert.equal(inicio.status, 302)
    const p = new URL(inicio.headers.get('location')!).searchParams
    assert.equal(p.get('scope'), scope)
    assert.equal(p.get('resource'), resource)
    const cookie = prepararPedidoGrok(p)!
    assert.equal(lerPedidoGrok(cookie)?.escolha, false)
    await assert.rejects(decidirGrok(cookie, true, 'testar'))
    const codigo = new URL(await decidirGrok(cookie, true)).searchParams.get('code')!
    assert.equal(
      (await trocar(bd, codigo, { client_id: cliente, resource, scope: 'desconhecido ' + scope })).status,
      400,
    )
    assert.equal(
      (
        await trocar(bd, codigo, {
          client_id: cliente,
          resource: resource === recurso ? recursoTeste : recurso,
          scope: scopes,
        })
      ).status,
      400,
    )
    const resultado = await (await trocar(bd, codigo, { client_id: cliente, resource, scope: scopes })).json()
    assert.equal(resultado.scope, scope)
    assert.equal(!!resultado.refresh_token, resource === recursoPistas)
    for (const alvo of [recurso, recursoTeste, recursoPistas]) {
      const lista = await req(bd, new URL(alvo).pathname, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + resultado.access_token, 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
      assert.equal(lista.status, alvo === resource ? 200 : 401)
    }
  }
  for (const scope of [
    '',
    'leads:simulate leads:unknown',
    ambito + ' ' + ambito,
    ambitoTeste + ' ' + ambitoPistas,
    ambito + '  ' + ambitoTeste,
  ]) {
    assert.equal((await auth(bd, { scope })).status, 400)
  }
  const invalidos: Record<string, string>[] = [
    { resource: 'https://example.org/mcp' },
    { code_challenge_method: 'plain' },
    { redirect_uri: retorno + 'extra' },
  ]
  for (const p of invalidos) assert.equal((await auth(bd, { ...p, scope: scopes })).status, 400)
  const params = new URLSearchParams({ ...parametros, scope: scopes })
  assert.equal(
    (await req(bd, '/oauth/authorize?' + params + '&resource=' + encodeURIComponent(recursoTeste))).status,
    400,
  )
  params.delete('resource')
  for (const opcao of ['testar', 'simular'] as const) {
    const inicio = await req(bd, '/oauth/authorize?' + params)
    assert.equal(inicio.status, 302)
    const p = new URL(inicio.headers.get('location')!).searchParams
    assert.equal(p.get('scope'), ambito + ' ' + ambitoTeste)
    assert.equal(p.has('resource'), false)
    const cookie = prepararPedidoGrok(p)!
    assert.equal(lerPedidoGrok(cookie)?.escolha, true)
    await assert.rejects(decidirGrok(cookie, true))
    const codigo = new URL(await decidirGrok(cookie, true, opcao)).searchParams.get('code')!
    const body = new URLSearchParams({
      client_id: clienteGrok,
      code: codigo,
      code_verifier: verificador,
      grant_type: 'authorization_code',
      scope: scopes,
    })
    const r = await (await req(bd, '/oauth/token', { method: 'POST', body })).json()
    assert.equal(r.scope, opcao === 'testar' ? ambitoTeste : ambito)
    assert.equal(r.refresh_token, undefined)
    assert.equal(
      (await req(bd, '/mcp/pistas', { headers: { authorization: 'Bearer ' + r.access_token } })).status,
      401,
    )
  }
  assert.ok(logs.some((l) => JSON.parse(l).perfil === 'escolha'))
  for (const valor of [parametros.state, parametros.code_challenge, segredo, verificador, 'leads:unknown'])
    assert.ok(!logs.join('').includes(valor))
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
