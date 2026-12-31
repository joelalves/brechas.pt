import assert from 'node:assert/strict'
import { test } from 'node:test'
import { identificador } from '../src/data/registro.ts'
import { origemOficial } from '../src/server/origens-marca.ts'

test('os nomes reconhecidos remetem para imagens fixas nas respetivas entidades', () => {
  const entidades = [
    ['Autoridade Tributária', 'www.portaldasfinancas.gov.pt'],
    ['Banco de Portugal', 'www.bportugal.pt'],
    ['Continente Online', 'mc.sonae.pt'],
    ['MEO', 'conteudos.meo.pt'],
    ['Millennium bcp', 'www.millenniumbcp.pt'],
    ['novobanco', 'www.novobanco.pt'],
    ['Vodafone', 'www.vodafone.pt'],
    ['Vodafone Portugal', 'www.vodafone.pt'],
    ['CINEL', 'w3.cinel.pt'],
    ['Universidade de Aveiro', 'www.ua.pt'],
  ]
  for (const [nome, dominio] of entidades) {
    const origem = origemOficial(identificador(nome))
    assert.ok(origem, nome)
    const url = new URL(origem)
    assert.equal(url.origin, 'https://' + dominio)
    assert.match(url.pathname, /\.(?:png|webp|jpe?g)$/i)
    assert.equal(url.search + url.hash + url.username + url.password, '')
  }
})

test('apenas os nomes alternativos explícitos partilham a marca', () => {
  assert.equal(origemOficial('vodafone'), origemOficial('vodafone-portugal'))
  assert.equal(origemOficial(identificador('SPIN · Banco de Portugal')), origemOficial('banco-de-portugal'))
  for (const id of [
    '',
    'MEO',
    'meo-pt',
    'outra-vodafone',
    'meo/../vodafone',
    'https://www.meo.pt/',
    'constructor',
    '__proto__',
    'toString',
  ]) {
    assert.equal(origemOficial(id), undefined, id)
  }
})
