import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir, transacao } from '../src/server/db.ts'
import { criar } from '../src/server/editorial.ts'
import { arquivo } from '../src/server/arquivo.ts'
import { integrar, relatorios } from '../src/server/recolha.ts'
import {
  arquivarPista,
  concluirPistas,
  contarPistas,
  filaPistas,
  guardarPistas,
  obterPista,
  paginaPistas,
  pistasPendentes,
} from '../src/server/pistas.ts'
import { restaurarLotePistas } from '../src/server/arquivo-pistas.ts'
import { saudeFontes } from '../src/server/saude-fontes.ts'
import type { Resultado } from '../src/server/fontes.ts'
import type { Ligacao } from '../src/server/ligacoes.ts'

function exemplo(n: number) {
  const pistas = Array.from({ length: n }, (_, i) => ({
    id: 'hn-' + (i + 1),
    data: '2026-12-01',
    titulo: 'Exemplo privado com acentos, aspas " e caracteres · ' + (i + 1),
    fonte: 'https://news.ycombinator.com/item?id=' + (i + 1),
  }))
  return { nome: 'Canal de exemplo', id: 'F01', lidas: n, selecionadas: [], falhou: false, pistas }
}

test('contagem e página de pistas excluem associações e arquivos antes de aplicar o limite', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  assert.equal(contarPistas(db), 0)
  assert.equal(obterPista(db, 'inexistente'), undefined)
  assert.equal(paginaPistas(db, null).pagina.total, 0)
  const r = exemplo(55)
  guardarPistas(db, [r])
  criar(db, { ...arquivo[0], fontes: [r.pistas[2].fonte] }, 'editor')
  assert.equal(arquivarPista(db, r.pistas[3].id), true)
  const todas = pistasPendentes(db)
  assert.equal(todas.length, 53)
  assert.equal(contarPistas(db), 53)
  assert.deepEqual(obterPista(db, r.pistas[0].id), r.pistas[0])
  for (const id of ['hn-3', 'hn-4', "' OR 1=1 --"]) assert.equal(obterPista(db, id), undefined)
  const primeira = paginaPistas(db, '-5')
  assert.equal(primeira.pagina.total, 53)
  assert.equal(primeira.pistas.length, 25)
  assert.deepEqual(
    [...primeira.pistas, ...paginaPistas(db, '2').pistas, ...paginaPistas(db, '900').pistas],
    todas,
  )
  const fila = filaPistas(db)
  assert.equal(fila.pendentes.length, 53)
  assert.equal(fila.pendentes[0].canal, 'F01')
  assert.deepEqual(fila.arquivadas(['hn-3', 'hn-4']), new Set(['hn-4']))
  assert.deepEqual(fila.arquivadas(['hn-3']), new Set())
})

for (const antiga of [false, true]) {
  test(
    'arquivo reversível preserva histórico e deduplicação na base ' + (antiga ? 'antiga' : 'nova'),
    (t) => {
      const db = abrir(':memory:')
      t.after(() => db.close())
      if (antiga)
        db.exec(`CREATE TABLE pistas(id TEXT PRIMARY KEY, titulo TEXT NOT NULL, data TEXT NOT NULL, fonte TEXT NOT NULL, arquivada INTEGER NOT NULL DEFAULT 0) STRICT;
     CREATE TABLE triagem_pistas(id TEXT PRIMARY KEY REFERENCES pistas(id), canal TEXT, artigo TEXT, ronda TEXT, motivo TEXT) STRICT`)
      const r = exemplo(135)
      const ids = new Set(r.pistas.slice(0, 128).map((p) => p.id))
      const plano = {
        analisadas: ids,
        irrelevantes: ids,
        emLeitura: new Set<string>(),
        semNovidade: new Map(),
      }
      guardarPistas(db, [r])
      const arquivar = () => concluirPistas(db, plano, 'ensaio-1')
      assert.throws(
        () =>
          transacao(db, () => {
            arquivar()
            throw Error('reverter')
          }),
        /reverter/,
      )
      assert.equal(contarPistas(db), 135)
      assert.equal(transacao(db, arquivar).arquivadas, 128)
      const lote = db.prepare('SELECT lote,length(dados) AS tamanho FROM arquivo_pistas').get()!
      assert.ok(Number(lote.tamanho) < Buffer.byteLength(JSON.stringify(r.pistas.slice(0, 128))))
      assert.equal(guardarPistas(db, [r]), 0)
      assert.equal(contarPistas(db), 7)
      const contexto = db.prepare(
        "SELECT count(*) AS n FROM triagem_pistas WHERE motivo='irrelevantes' AND ronda='ensaio-1' AND canal='F01'",
      )
      assert.equal(contexto.get()!.n, 128)
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
      assert.deepEqual(filaPistas(db).arquivadas(['hn-1', 'hn-135']), new Set(['hn-1']))
      assert.equal(restaurarLotePistas(db, Number(lote.lote)), 128)
      assert.equal(contexto.get()!.n, 128)
      assert.equal(contarPistas(db), 7)
      for (const p of r.pistas) {
        const linha = db.prepare('SELECT id,data,titulo,fonte FROM pistas WHERE id=?').get(p.id)!
        assert.deepEqual({ ...linha }, p)
      }
    },
  )
}

test('disponibilidade por fonte e domínio pondera pedidos, exclui cache e preserva rondas antigas', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const ligacao = (ms: number, status: number): Ligacao => ({
    inicio: '2026-12-30T14:00:00Z',
    operacao: 'indice',
    dominio: 'exemplo.invalid',
    status,
    resposta_ms: ms,
    duracao_ms: ms,
    estado: status === 304 ? 'inalterada' : status === 200 ? 'ok' : 'falha',
    ...(status === 429 ? { motivo: 'http_429' as const } : {}),
  })
  const a: Resultado = {
    id: 'F01',
    nome: 'A',
    lidas: 1,
    selecionadas: [],
    falhou: false,
    movimentos: [ligacao(100, 304), { estado: 'cache', dominio: 'exemplo.invalid' }],
  }
  const b: Resultado = {
    ...a,
    id: 'F02',
    nome: 'B',
    movimentos: [ligacao(200, 429), { estado: 'adiada', dominio: 'exemplo.invalid' }],
  }
  const r = integrar(db, [a, b], 'manual', true)
  assert.ok(!('medicoes' in r))
  integrar(db, [{ ...a, movimentos: [ligacao(40, 200), ligacao(10, 200)] }], 'manual', true)
  const rondas = relatorios(db)
  assert.deepEqual(saudeFontes(rondas, 'dominios'), [
    { nome: 'exemplo.invalid', pedidos: 4, falhas: 1, media: 88, sucesso: 0.75 },
  ])
  assert.deepEqual(saudeFontes(rondas, 'fontes'), [
    { nome: 'F02 · B', pedidos: 1, falhas: 1, media: 200, sucesso: 0 },
    { nome: 'F01 · A', pedidos: 3, falhas: 0, media: 50, sucesso: 1 },
  ])
  assert.deepEqual(saudeFontes([r], 'fontes'), [])
})
