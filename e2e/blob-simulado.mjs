import assert from 'node:assert/strict'

// Armazenamento isolado em memória. Os testes nunca fazem pedidos à Vercel.
let dados
let versao = 0
let falha = ''
export const simular = (modo) => {
  falha = modo
}
export const revisao = () => versao
export const tamanho = () => dados?.length ?? 0
export class BlobPreconditionFailedError extends Error {}

export async function get(caminho, opcoes) {
  assert.equal(caminho, 'brechas-pt/registo-v1.sqlite')
  assert.equal(opcoes.access, 'private')
  assert.equal(opcoes.useCache, false)
  if (falha === 'leitura') throw Error('Indisponível')
  if (!dados) return null
  const etag = `"leitura-${versao}"`
  if (falha === 'entre-leituras' && opcoes.ifNoneMatch) {
    return { statusCode: 200, stream: new Response('outra edição').body, blob: { etag: 'outra' } }
  }
  if (opcoes.ifNoneMatch === etag) return { statusCode: 304, stream: null, blob: { etag } }
  return { statusCode: 200, stream: new Response(dados).body, blob: { etag, size: dados.length } }
}

export async function head(caminho) {
  assert.equal(caminho, 'brechas-pt/registo-v1.sqlite')
  assert.ok(dados)
  return { etag: String(versao) }
}

export async function put(caminho, buffer, opcoes) {
  assert.equal(caminho, 'brechas-pt/registo-v1.sqlite')
  assert.equal(opcoes.access, 'private')
  assert.equal(opcoes.addRandomSuffix, false)
  assert.equal(opcoes.allowOverwrite, !!dados)
  assert.equal(opcoes.ifMatch, dados ? String(versao) : undefined)
  if (falha === 'escrita') throw Error('Indisponível')
  if (falha === 'concorrencia') throw new BlobPreconditionFailedError()
  dados = Buffer.from(buffer)
  versao++
  if (falha === 'resposta-perdida') throw new BlobPreconditionFailedError()
  return { etag: String(versao) }
}
