import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { logotipo, logotipos } from '../src/data/logotipos.ts'
import { identificador } from '../src/data/registro.ts'

test('cada entidade documentada tem a marca local correta e uma origem HTTPS', async () => {
  const doc = await readFile('docs/logotipos.md', 'utf8')
  const nomes = new Set<string>()
  for (const linha of doc.split('\n').filter((l) => l.startsWith('| ') && l.includes('public/logos/'))) {
    const nome = linha.split('|')[1].trim()
    const id = identificador(nome)
    const marca = logotipo(id)
    assert.ok(!nomes.has(id), nome)
    nomes.add(id)
    assert.match(marca.imagem, /^\/logos\/[a-z0-9-]+\.png$/, nome)
    assert.ok(linha.includes('(../public' + marca.imagem + ')'), nome)
    assert.match(linha, /\]\(https:\/\/[^ ]+\) \|$/, nome)
    assert.ok(marca.webp, nome)
  }
  assert.ok(nomes.size >= 48)
  assert.equal(logotipo(identificador('Outra empresa portuguesa')).imagem, '')
  assert.equal(logotipo(identificador('CINEL'), '/logos/outra.svg').imagem, '/logos/outra.svg')
})

test('os WebP estáticos preservam o tamanho, transparência e cor visível dos PNG', async () => {
  let total = 0,
    otimizado = 0
  for (const nome of logotipos) {
    const antes = await readFile('public/logos/' + nome + '.png')
    const depois = await readFile('dist/client/logos/' + nome + '.webp')
    const abrir = (imagem: Buffer) => sharp(imagem).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const [a, b] = await Promise.all([abrir(antes), abrir(depois)])
    assert.equal(b.info.width, a.info.width, nome)
    assert.equal(b.info.height, a.info.height, nome)
    assert.equal(a.info.channels, 4)
    assert.equal(b.info.channels, 4)
    for (let i = 0; i < a.data.length; i += 4) {
      if (!a.data[i + 3]) a.data.fill(0, i, i + 3)
      if (!b.data[i + 3]) b.data.fill(0, i, i + 3)
    }
    assert.ok(a.data.equals(b.data), nome)
    total += antes.length
    otimizado += depois.length
  }
  assert.ok(otimizado < total)
})

test('apenas os logótipos com versão WebP pré-renderizada recebem uma alternativa', () => {
  assert.deepEqual(logotipo('abanca'), { imagem: '/logos/abanca.png', webp: '/logos/abanca.webp' })
  assert.deepEqual(logotipo('abanca', '/logos/outra.svg'), { imagem: '/logos/outra.svg', webp: undefined })
  assert.equal(logotipo('toString').imagem, '')
  assert.equal(logotipo('outro', '/logos/funko.png').webp, '/logos/funko.webp')
})
