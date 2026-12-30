import assert from 'node:assert/strict'

// Armazenamento isolado em memória. Os testes nunca fazem pedidos à Vercel.
let dev = false
export function prepararDev(base) {
  dev = true
  dados = base
  versao = 1
  falha = ''
}
function verificarDestino(caminho, opcoes) {
  assert.equal(caminho, dev ? 'brechas-pt-dev/teste.sqlite' : 'brechas-pt/registo-v1.sqlite')
  assert.equal(opcoes.storeId, dev ? 'store_copia' : undefined)
}
let dados
let versao = 0
let consultas = 0
export const leituras = () => consultas
let transferencias = 0
export const descargas = () => transferencias
let atrasar
export function suspenderProximaLeitura() {
  const inicio = Promise.withResolvers()
  const fim = Promise.withResolvers()
  atrasar = () => {
    inicio.resolve()
    return fim.promise
  }
  return { iniciada: inicio.promise, retomar: fim.resolve }
}
export function substituirExternamente(base) {
  const anterior = dados
  dados = base
  versao++
  return () => {
    dados = anterior
    versao++
  }
}
let falha = ''
export const simular = (modo) => {
  falha = modo
}
export const revisao = () => versao
export const tamanho = () => dados?.length ?? 0
export class BlobPreconditionFailedError extends Error {}

export async function get(caminho, opcoes) {
  consultas++
  verificarDestino(caminho, opcoes)
  assert.equal(opcoes.access, 'private')
  assert.equal(opcoes.useCache, false)
  if (falha === 'leitura') throw Error('Indisponível')
  if (!dados) return null
  const etag = `"leitura-${versao}"`
  if (falha === 'entre-leituras' && opcoes.ifNoneMatch) {
    return { statusCode: 200, stream: new Response('outra edição').body, blob: { etag: 'outra' } }
  }
  const inalterado = opcoes.ifNoneMatch === etag
  if (!inalterado) transferencias++
  const resposta = inalterado
    ? { statusCode: 304, stream: null, blob: { etag } }
    : { statusCode: 200, stream: new Response(dados).body, blob: { etag, size: dados.length } }
  if (atrasar) {
    const esperar = atrasar
    atrasar = undefined
    await esperar()
  }
  return resposta
}

export async function head(caminho, opcoes) {
  verificarDestino(caminho, opcoes)
  assert.ok(dados)
  return { etag: String(versao) }
}

export async function put(caminho, buffer, opcoes) {
  verificarDestino(caminho, opcoes)
  assert.equal(opcoes.access, 'private')
  assert.equal(opcoes.addRandomSuffix, false)
  assert.equal(opcoes.allowOverwrite, !!dados)
  if (dados) {
    assert.ok(opcoes.ifMatch)
    if (opcoes.ifMatch !== String(versao)) throw new BlobPreconditionFailedError()
  } else assert.equal(opcoes.ifMatch, undefined)
  if (falha === 'escrita') throw Error('Indisponível')
  if (falha === 'concorrencia') throw new BlobPreconditionFailedError()
  dados = Buffer.from(buffer)
  versao++
  if (falha === 'resposta-perdida') throw new BlobPreconditionFailedError()
  return { etag: String(versao) }
}
