import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contiene, palabras } from '../src/data/busqueda.ts'
import { amostra } from '../scripts/amostra.ts'
import { abrir } from '../src/server/db.ts'
import { canal, receber, gerir, caixa } from '../src/server/avisos.ts'
import { gerar, cifrar, ler } from '../src/data/canal.ts'
import { filtrar, contexto, validar, lerFicha } from '../src/data/registro.ts'
import { xml, csv } from '../src/data/publico.ts'
import { visitar } from '../src/data/novedades.ts'
import { guiaDe } from '../src/data/guias.ts'
import { publicadas } from '../src/server/editorial.ts'

test('metadados opcionais, grupos e filtros compostos', () => {
  const f = amostra[0]
  const campos = {
    ...f,
    tipo: 'Instituição',
    regiao: 'Viana do Castelo',
    resposta: 'Comunicado de teste',
    fornecedor: 'Prestador de Évora',
    incidente: '2026-04-04',
    detecao: '2026-04-11',
    dados: f.dados.join(','),
    fontes: f.fontes.join('\n'),
  }
  const ficha = lerFicha(new URLSearchParams(campos))
  validar(ficha)
  assert.equal(contexto(ficha).regiao, campos.regiao)
  assert.throws(() => validar({ ...f, incidente: '2026-02-31' }))
  assert.throws(() => validar({ ...f, detecao: '2025-01-03', incidente: '2025-02-03' }))
  assert.throws(() => validar({ ...f, certificacao: 'ISO sem fonte' }))
  assert.throws(() => validar({ ...f, logotipo: 'https://example.org/img.png' }))
  const lista = [f, ficha, amostra[1]].map((v, i) => ({
    ...v,
    id: String(i),
    publicada: v.data,
    automatica: i === 1,
  }))
  const q = (params: string) => filtrar(lista, new URLSearchParams(params)).map((f) => f.id)
  assert.deepEqual(q('repetidas=1'), ['0', '1'])
  assert.deepEqual(q('q=evora&mes=12&estado=pendente&tipo=Instituição&regiao=Viana+do+Castelo'), ['1'])
  assert.deepEqual(q('q=evora&estado=revista'), [])
  assert.equal(guiaDe('Cartão de crédito')?.id, 'cartoes')
  assert.equal(guiaDe('NIF')?.id, 'documentos')
  assert.equal(guiaDe('Pedidos de comparticipação (alegação)')?.id, 'saude')
  assert.equal(guiaDe('Registos de encomendas (alegação)')?.id, 'encomendas')
  assert.equal(guiaDe('Dados por especificar'), undefined)
})
test('a pesquisa distingue categorias, texto e ordenação sem modificar a lista original', () => {
  const lista = amostra.slice(0, 2).map((f, i) => ({
    ...f,
    id: String(i),
    publicada: f.data,
    dados: i ? ['Endereços IP'] : ['Correspondência eletrónica'],
  }))
  const procurar = (filtros: string) => filtrar(lista, new URLSearchParams(filtros)).map((f) => f.id)
  assert.deepEqual(procurar('ordem=antigas'), ['1', '0'])
  assert.deepEqual(procurar(''), ['0', '1'])
  assert.deepEqual(procurar('dados=IP+ou+localização'), ['1'])
  assert.deepEqual(procurar('dados=Correspondência+eletrónica&q=mensagens+privadas'), ['0'])
  assert.deepEqual(procurar('dados=Mensagens+privadas&q=localizacao'), [])
})
test('exportações protegem fórmulas e caracteres especiais', () => {
  const texto = csv([{ titulo: ' =SUM(2)', nome: '"X", Y' }], ['titulo', 'nome'])
  assert.ok(texto.includes("' =SUM(2)"))
  assert.ok(texto.includes('""X"", Y'))
  assert.equal(xml('A&B <C>'), 'A&amp;B &lt;C&gt;')
})
test('a marca de novidade respeita a visita anterior', () => {
  const inicio = visitar(undefined, 1000)
  assert.equal(visitar(inicio, 3000).anterior, 1000)
  assert.equal(visitar(visitar(inicio, 3000), 7200000).anterior, 3000)
})
test('a caixa confidencial aceita apenas mensagens cifradas e mantém os dados fora das notícias', async (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const par = await gerar()
  const msg = 'Comunicação de teste sobre uma entidade fictícia.'
  const pacote = await cifrar(par.publica, msg)
  assert.equal(receber(db, pacote), 409)
  assert.equal(
    gerir(db, new URLSearchParams({ acao: 'ativar', publica: par.privada, confirmar: 'sim' })),
    false,
  )
  assert.ok(gerir(db, new URLSearchParams({ acao: 'ativar', publica: par.publica, confirmar: 'sim' })))
  const { marca } = canal(db)!
  assert.equal(receber(db, { marca, texto: msg }), 400)
  assert.equal(receber(db, { ...pacote, marca, extra: msg }), 201)
  const [entrada] = caixa(db)
  assert.equal(JSON.stringify(entrada).includes(msg), false)
  assert.equal(await ler(par.privada, JSON.parse(entrada.pacote)), msg)
  assert.deepEqual(publicadas(db), [])
  assert.equal(gerir(db, new URLSearchParams({ acao: 'desativar', marca })), true)
  assert.equal(receber(db, { ...pacote, marca }), 409)
  assert.equal(gerir(db, new URLSearchParams({ acao: 'apagar', id: entrada.id, confirmar: 'sim' })), true)
  assert.equal(caixa(db).length, 0)
})

test('as expressões portuguesas conservam os equivalentes em pedidos seguidos', () => {
  for (const [q, texto] of [
    ['número de identificação fiscal', 'identificacao fiscal'],
    ['contas bancárias', 'iban'],
    ['finanças', 'autoridade tributaria'],
    ['telemóveis', 'telefone'],
    ['palavras passe', 'senha'],
  ]) {
    const termo = contiene(palabras(q))
    assert.ok(termo(texto), q)
    assert.ok(!termo('informacao diferente'))
    assert.ok(termo(texto))
  }
})
