import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from '../src/server/db.ts'
import { alterar, obter, publicadas } from '../src/server/editorial.ts'
import { integrar } from '../src/server/recolha.ts'
import { validar, lerFicha, filtrar } from '../src/data/registro.ts'
import { arquivo } from '../src/server/arquivo.ts'
import { camposCoima, centimos, resumoCoimas } from '../src/data/sancoes.ts'

const campos = {
  coimaEstado: 'aplicada',
  coimaAmbito: 'PT',
  coimaAutoridade: 'Autoridade de teste',
  coimaProcesso: 'TESTE 2025/8',
  coimaValor: '91,09',
  coimaData: '2025-03-01',
  coimaNota: 'Relação com o incidente demonstrada na decisão.',
  coimaFonte: 'https://example.org/decisao',
}
const ler = (outros: Record<string, string> = {}) => ({
  ...arquivo[0],
  sancao: lerFicha(new URLSearchParams({ ...campos, ...outros })).sancao,
})
test('valor monetário, estado, referência e fonte da decisão são validados no servidor', () => {
  validar(ler())
  assert.equal(centimos('91,09'), 9109)
  assert.equal(centimos('0.01'), 1)
  assert.equal(camposCoima(ler().sancao).coima_eur, 91.09)
  for (const valor of ['0', '00', '1,000', '-1', '1e4', '1.000,00', '12,333', 'Infinity', '100000000000'])
    assert.throws(() => validar(ler({ coimaValor: valor })))
  const invalidos: Record<string, string>[] = [
    { coimaFonte: '' },
    { coimaFonte: 'http://example.org' },
    { coimaAcompanhamento: 'javascript:alert(1)' },
    { coimaProcesso: '' },
    { coimaEstado: 'sem-coima' },
    { coimaEstado: 'anulada' },
    { coimaEstado: 'investigacao' },
    { coimaEstado: '__proto__' },
    { coimaData: '2024-02-31' },
    { coimaData: '2999-01-01' },
    { coimaAmbito: 'UE' },
    { coimaNota: '' },
    { coimaAutoridade: '' },
  ]
  for (const outro of invalidos) assert.throws(() => validar(ler(outro)))
  for (const estado of ['anulada', 'sem-coima', 'investigacao', 'aplicada', 'impugnada']) {
    const f = ler({ coimaEstado: estado, coimaValor: '' })
    validar(f)
    assert.equal(camposCoima(f.sancao).coima_eur, null)
  }
  assert.equal(lerFicha(new URLSearchParams({ coimaEstado: '' })).sancao, null)
  assert.equal(camposCoima().coima_estado, 'desconhecida')
})

test('coimas por jurisdição e processo, sem somar recursos nem considerar a ausência de dados uma decisão', () => {
  const db = abrir(':memory:')
  try {
    integrar(db, [], 'diária')
    const fichas = publicadas(db)
    for (const f of fichas) validar(f)
    const r = resumoCoimas(fichas)
    assert.equal(r.comCoima, 3)
    assert.equal(r.semDados, fichas.length - 3)
    assert.equal(r.semCoima, 0)
    assert.deepEqual(
      r.territorios.map((t) => [t.ambito, t.numero, t.impugnadas, t.total]),
      [
        ['PT', 2, 1, 63370000],
        ['externo', 1, 1, 26500000000],
      ],
    )
    assert.equal(filtrar(fichas, new URLSearchParams('coima=com&ano=2021')).length, 2)
    assert.equal(filtrar(fichas, new URLSearchParams('coima=impugnada')).length, 2)
    assert.equal(filtrar(fichas, new URLSearchParams('coima=desconhecida')).length, r.semDados)
    const atual = { ...r.processos[0], sancao: ler().sancao! }
    const anterior = { ...atual, sancao: { ...atual.sancao, data: '2024-12-01', valor: '300' } }
    const anulada = {
      ...atual,
      sancao: { ...atual.sancao, data: '2026-03-01', estado: 'anulada' as const, valor: '' },
    }
    assert.equal(resumoCoimas([anterior, atual]).territorios[0].total, 9109)
    assert.equal(resumoCoimas([anterior, anulada]).territorios[0].total, null)
    assert.equal(
      resumoCoimas([{ ...atual, sancao: ler({ coimaValor: '' }).sancao }]).territorios[0].total,
      null,
    )
  } finally {
    db.close()
  }
})

test('a publicação respeita a edição privada, a remoção, a retirada e a referência única', () => {
  const db = abrir(':memory:')
  try {
    integrar(db, [], 'diária')
    const [a, b] = resumoCoimas(publicadas(db)).processos
    const original = obter(db, a.id)!.trabalho
    assert.deepEqual(original.sancao, a.sancao)
    assert.throws(
      () =>
        alterar(db, b.id, 1, 'editor', {
          acao: 'corrigir',
          conferido: true,
          ficha: {
            ...obter(db, b.id)!.trabalho,
            sancao: { ...a.sancao, processo: a.sancao.processo.toLowerCase() },
          },
        }),
      /já consta/,
    )
    const consultar = () => publicadas(db).find((f) => f.id === a.id)?.sancao
    const ficha = { ...original, sancao: ler().sancao }
    alterar(db, a.id, 1, 'editor', { acao: 'guardar', ficha })
    assert.deepEqual(consultar(), a.sancao)
    assert.deepEqual(obter(db, a.id)?.trabalho.sancao, ficha.sancao)
    alterar(db, a.id, 2, 'editor', { acao: 'corrigir', conferido: true, ficha })
    assert.deepEqual(consultar(), ficha.sancao)
    alterar(db, a.id, 3, 'editor', {
      acao: 'corrigir',
      conferido: true,
      ficha: { ...original, sancao: null },
    })
    integrar(db, [], 'diária')
    assert.equal(consultar(), null)
    assert.equal(resumoCoimas(publicadas(db)).comCoima, 2)
    alterar(db, b.id, 1, 'editor', { acao: 'retirar', motivo: 'teste' })
    assert.equal(resumoCoimas(publicadas(db)).comCoima, 1)
  } finally {
    db.close()
  }
})
