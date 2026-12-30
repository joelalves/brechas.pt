import { test } from 'node:test'
import assert from 'node:assert/strict'
import { amostra } from '../scripts/amostra.ts'
import { abertura, paragrafos, realcar } from '../src/data/paragrafos.ts'
import { contexto, lerFicha, validar } from '../src/data/registro.ts'
import { cronologia } from '../src/server/cronologia.ts'
import { comDecisao } from '../src/server/decisoes.ts'
import { arquivo } from '../src/server/arquivo.ts'

const frase = (n: number) => 'A' + 'a'.repeat(n - 2) + '.'
test('parágrafos em português sem cortar frases, abreviaturas ou a última frase curta', () => {
  const texto = [150, 100, 120, 90, 200].map(frase).join(' ')
  assert.deepEqual(
    paragrafos(texto).map((p) => p.length),
    [251, 211, 200],
  )
  assert.equal(paragrafos(texto).join(' '), texto)
  assert.deepEqual(
    paragrafos([200, 150, 120, 30].map(frase).join(' ')).map((p) => p.length),
    [200, 302],
  )
  assert.deepEqual(paragrafos('Um aviso.\n\nOutro aviso.'), ['Um aviso.', 'Outro aviso.'])
  const ultima = 'A empresa S.A. de Lisboa publicou em exemplo.pt um comunicado sobre 1.200 clientes.'
  assert.deepEqual(paragrafos(frase(260) + ' ' + ultima), [frase(260), ultima])
  assert.deepEqual(abertura('Um aviso.'), [])
  assert.deepEqual(realcar('A (1). B (2).', ['(1)', 'B (2)', '.*']), ['A ', '(1)', '. ', 'B (2)', '.'])
})

test('o editor só pode assinalar excertos existentes e acontecimentos datados com fonte da ficha', () => {
  const f = amostra[0]
  const campos = new URLSearchParams({
    ...f,
    dados: f.dados.join(','),
    fontes: f.fontes.join('\n'),
    destaques: 'extraíram dados de clientes',
    marcos: '2026-12-23 | ' + f.fontes[0] + ' | A entidade publicou um esclarecimento.',
  })
  const ficha = lerFicha(campos)
  validar(ficha)
  const m = ficha.marcos![0]
  for (const alteracao of [
    { dia: '2026-02-31' },
    { dia: '2999-01-01' },
    { texto: '' },
    { texto: frase(161) },
    { fonte: 'https://example.org/outra' },
  ])
    assert.throws(() => validar({ ...ficha, marcos: [{ ...m, ...alteracao }] }))
  assert.throws(() => validar({ ...ficha, destaques: ['excerto inexistente'] }))
  campos.set('marcos', 'linha incompleta')
  assert.throws(() => validar(lerFicha(campos)))
})

test('cronologia agrupa o mesmo dia, mantém a ordem das fontes e não confunde alegações com incidentes', () => {
  const f = amostra[0]
  const m = { dia: f.data, texto: 'A entidade esclareceu a situação.', fonte: f.fontes[0] }
  const dias = cronologia({ ...f, incidente: '2026-11-17', detecao: '2026-11-18', marcos: [m] })
  assert.deepEqual(
    dias.map(([dia]) => dia),
    [f.data, '2026-11-18', '2026-11-17'],
  )
  assert.equal(dias[0][1].length, 2)
  assert.equal(dias[0][1][1].texto, m.texto)
  const pista = cronologia({ ...f, incidente: '2026-11-17', emInvestigacao: 'sim' })
  assert.equal(pista.length, 1)
  assert.match(pista[0][1][0].texto, /alegação/)
  const lisboa = arquivo.find((x) => x.entidade === 'Município de Lisboa')!
  const caso = comDecisao('municipio-de-lisboa-2021-07-01', lisboa)
  assert.equal(contexto(caso).tipo, 'Instituição')
  assert.deepEqual(cronologia(caso).at(-1)![1][0].fontes, [lisboa.fontes[0]])
  assert.deepEqual(
    cronologia(caso).map(([dia]) => dia),
    ['2026-09-10', '2026-01-27', '2025-08-06', '2024-08-13', '2022-01-14', caso.data],
  )
  assert.equal(cronologia({ ...caso, sancao: null }).length, 1)
  const posterior = { ...m, dia: '2026-12-29', fonte: 'https://example.org/seguimento' }
  const seguimento = cronologia({ ...f, fontes: [...f.fontes, posterior.fonte], marcos: [posterior] })
  assert.deepEqual(seguimento[0][1][0].fontes, [posterior.fonte])
  assert.deepEqual(seguimento[1][1][0].fontes, f.fontes)
})
