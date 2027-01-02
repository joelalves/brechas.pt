import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { amostra } from '../scripts/amostra.ts'
import { abrir } from '../src/server/db.ts'
import { criar, publicadas, publicarAutomaticamente } from '../src/server/editorial.ts'
import {
  associarMarcas,
  guardarMarcas,
  imagensDasFichas,
  marcasPublicas,
  prepararMarcas,
} from '../src/server/marcas.ts'
import { atribuirMarca, grupoEntidade, marcaEntidade, marcaLocal } from '../src/data/logotipos.ts'
import { origemOficial } from '../src/server/origens-marca.ts'

const png = readFileSync('public/logos/cinel.png')
const resposta = (dados: Uint8Array = png, tipo = 'image/png') =>
  new Response(new Uint8Array(dados), { headers: { 'content-type': tipo } })
const ficha = (entidade: string, logotipo?: string) => ({ ...amostra[0], entidade, logotipo })
function base(t: TestContext) {
  const db = abrir(':memory:')
  t.after(() => db.close())
  return db
}

test('atribui a marca local por nome completo, sem substituir escolhas nem confundir entidades', () => {
  for (const [nome, marca] of [
    ['PIZZA HUT   PORTUGAL', 'pizza-hut'],
    ['Pizza Hut', 'pizza-hut'],
    ['Smartex Europe, Unipessoal Lda.', 'smartex'],
    ['TopAtlântico', 'topatlantico'],
    ['Heymondo', 'heymondo'],
    ['Brico Depôt', 'brico-depot'],
    ['Hospital CUF', 'cuf'],
    ['Médis', 'medis'],
    ['Ambitus S.A.', 'ambitus'],
  ]) {
    assert.equal(atribuirMarca(ficha(nome)).logotipo, '/logos/' + marca + '.png')
  }
  const manual = ficha('Pizza Hut Portugal', '/logos/cinel.png')
  assert.equal(atribuirMarca(manual), manual)
  assert.equal(marcaEntidade('Pizza Hut Portugal Serviços'), undefined)
  assert.equal(marcaEntidade('Médis e Hospital CUF'), undefined)
  assert.deepEqual(grupoEntidade('Médis e Hospital CUF'), ['Médis', 'Hospital CUF'])
  assert.equal(marcaEntidade('Ambitus S.A. e Contract Mastery Lda.'), undefined)
  assert.equal(marcaEntidade('Contract Mastery Lda.'), undefined)
})

test('uma nova ficha privada usa só a origem verificada e a imagem é gravada após a criação', async (t) => {
  const db = base(t)
  const meo = ficha('MEO')
  const outra = ficha('Empresa Confidencial')
  const pedidos = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, origemOficial('meo'))
    return resposta()
  })
  const plano = await prepararMarcas(db, [], 100, { investigacao: [meo, outra], apenasPrivadas: true })
  assert.equal(guardarMarcas(db, plano).guardadas, 0)
  criar(db, meo, 'investigação automática')
  criar(db, outra, 'investigação automática')
  assert.equal(guardarMarcas(db, plano).guardadas, 1)
  assert.match(imagensDasFichas(db, [meo, outra])!.get('MEO')!, /^data:image\/webp;base64,/)
  assert.equal(imagensDasFichas(db, [outra])?.size, 0)
  assert.equal(publicadas(db).length, 0)
  assert.equal((await prepararMarcas(db, [])).balanco.procuradas, 0)
  assert.equal(pedidos.mock.callCount(), 1)
})

test('respeita os ficheiros reais, a escolha editorial, os rascunhos e o estado de validação', async (t) => {
  const db = base(t)
  assert.equal(marcaLocal('cinel', '/logos/abanca.png'), '/logos/abanca.png')
  assert.equal(marcaLocal('cinel', '/logos/falta.png'), '/logos/cinel.png')
  assert.equal(marcaLocal('cinel', '/logos/cinel.webp'), '/logos/cinel.webp')
  assert.equal(marcaLocal('bancobig'), '/logos/bancobig.png')
  publicarAutomaticamente(db, ficha('MEO', '/logos/cinel.png'))
  publicarAutomaticamente(db, ficha('CINEL'))
  criar(db, ficha('Reservada'), 'editor')
  const fetch = t.mock.method(globalThis, 'fetch')
  const plano = await prepararMarcas(db, [])
  assert.equal(plano.balanco.procuradas, 0)
  assert.equal(plano.balanco.falhas, 0)
  assert.equal(fetch.mock.callCount(), 0)
  assert.ok(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='marcas_agente'").get())
})

test('normaliza PNG, deduplica pedidos, conserva as fichas e reutiliza a imagem entre execuções', async (t) => {
  const db = base(t)
  for (const nome of ['Vodafone', 'Vodafone Portugal', 'Vodafone'])
    publicarAutomaticamente(db, ficha(nome, '/logos/ausente.png'))
  const estado = () => db.prepare('SELECT * FROM fichas').all()
  const antes = estado()
  const pedidos = t.mock.method(globalThis, 'fetch', async (url: string, op: RequestInit) => {
    assert.equal(url, origemOficial('vodafone'))
    assert.equal(op.redirect, 'error')
    assert.equal(op.credentials, 'omit')
    assert.ok(op.signal)
    return resposta()
  })
  const plano = await prepararMarcas(db, [])
  assert.equal(guardarMarcas(db, plano).guardadas, 2)
  assert.equal(guardarMarcas(db, plano).guardadas, 0)
  assert.deepEqual(estado(), antes)
  const copia = base(t)
  copia.deserialize(db.serialize())
  copia.exec('PRAGMA query_only=ON')
  const fichas = associarMarcas(copia, publicadas(copia))
  const mapa = marcasPublicas.get(fichas)
  assert.equal(mapa?.size, 2)
  const url = mapa!.get('Vodafone')!
  assert.match(url, /^data:image\/webp;base64,/)
  const meta = await sharp(Buffer.from(url.split(',')[1], 'base64')).metadata()
  assert.ok(meta.width <= 72 && meta.height <= 72 && meta.format === 'webp')
  assert.ok(!JSON.stringify(fichas).includes('base64'))
  assert.equal((await prepararMarcas(copia, [])).balanco.procuradas, 0)
  assert.equal(pedidos.mock.callCount(), 1)
})

test('só associa uma entidade nova depois da publicação e ignora uma edição local concorrente', async (t) => {
  const db = base(t)
  t.mock.method(globalThis, 'fetch', async () => resposta())
  const meo = ficha('MEO')
  const canal = { nome: 'Teste', lidas: 2, falhou: false, selecionadas: [meo, ficha('Pista privada')] }
  const plano = await prepararMarcas(db, [canal])
  assert.equal(plano.balanco.procuradas, 1)
  assert.equal(guardarMarcas(db, plano).guardadas, 0)
  publicarAutomaticamente(db, meo)
  db.exec(`UPDATE fichas SET visivel=json_set(visivel,'$.logotipo','/logos/cinel.png')`)
  assert.equal(guardarMarcas(db, plano).guardadas, 0)
  db.exec(`UPDATE fichas SET visivel=json_remove(visivel,'$.logotipo')`)
  assert.equal(guardarMarcas(db, plano).guardadas, 1)
  db.exec('UPDATE fichas SET visivel=NULL')
  assert.equal(marcasPublicas.get(associarMarcas(db, publicadas(db))), undefined)
})

test('uma falha de ligação fica isolada e tem espera de 24 horas, a ausência de correspondência aguarda 7 dias', async (t) => {
  const db = base(t)
  publicarAutomaticamente(db, ficha('MEO'))
  publicarAutomaticamente(db, {
    ...ficha('Marca Segura'),
    fontes: ['https://haveibeenpwned.com/Breach/MarcaSegura'],
  })
  publicarAutomaticamente(db, {
    ...ficha('Nome Vago'),
    fontes: ['https://haveibeenpwned.com.exemplo.pt/Breach/NomeVago'],
  })
  const pedidos: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    pedidos.push(url)
    if (url === origemOficial('meo')) throw new DOMException('timeout', 'TimeoutError')
    if (url === 'https://logos.haveibeenpwned.com/MarcaSegura.png') return resposta()
    assert.equal(new URL(url).hostname, 'www.wikidata.org')
    return Response.json({ search: [] })
  })
  const dia = 86400000
  assert.deepEqual(guardarMarcas(db, await prepararMarcas(db, [], 100)), {
    guardadas: 1,
    procuradas: 3,
    adiadas: 0,
    semCorrespondencia: 1,
    falhas: 1,
  })
  assert.equal((await prepararMarcas(db, [], 100 + dia - 1)).balanco.adiadas, 2)
  assert.equal(pedidos.length, 3)
  assert.equal((await prepararMarcas(db, [], 100 + dia)).balanco.procuradas, 1)
  assert.equal((await prepararMarcas(db, [], 100 + 7 * dia)).balanco.procuradas, 2)
})

test('rejeita SVG, MIME incorreto, respostas grandes ou redirecionadas e imagens demasiado pequenas', async (t) => {
  const db = base(t)
  publicarAutomaticamente(db, ficha('MEO'))
  const pequena = await sharp(png).resize(16, 16).png().toBuffer()
  const respostas = [
    resposta(Buffer.from('<svg></svg>')),
    resposta(png, 'image/jpeg'),
    resposta(new Uint8Array(410000)),
    Response.redirect('https://exemplo.pt'),
    resposta(pequena),
  ]
  t.mock.method(globalThis, 'fetch', async () => respostas.shift()!)
  for (let i = 0; i < 5; i++) {
    const plano = await prepararMarcas(db, [], i * 86400000)
    assert.equal(guardarMarcas(db, plano).falhas, 1)
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM marcas_agente WHERE imagem IS NOT NULL').get()!.n, 0)
})

test('limita o lote, adia quando a base está cheia e reverte apenas a escrita opcional', async (t) => {
  const db = base(t)
  for (const nome of ['MEO', 'novobanco', 'Vodafone', 'Millennium bcp'])
    publicarAutomaticamente(db, ficha(nome))
  const rede = t.mock.method(globalThis, 'fetch', async () => resposta())
  const plano = await prepararMarcas(db, [])
  assert.equal(plano.balanco.adiadas, 1)
  db.exec('BEGIN; CREATE TABLE marcas_agente (invalida TEXT)')
  assert.equal(guardarMarcas(db, plano).falhas, 3)
  db.exec(
    'DROP TABLE marcas_agente; CREATE TABLE cheia(b BLOB); INSERT INTO cheia VALUES(zeroblob(6291456)); COMMIT',
  )
  assert.equal((await prepararMarcas(db, [])).balanco.adiadas, 4)
  assert.equal(rede.mock.callCount(), 3)
})

test('múltiplas fichas e variantes do nome usam só a miniatura pública em falta', async (t) => {
  const db = base(t)
  t.mock.method(globalThis, 'fetch', async () => resposta())
  for (const nome of ['MEO', 'Meo', 'MEO']) publicarAutomaticamente(db, ficha(nome))
  publicarAutomaticamente(db, ficha('meo', '/logos/cinel.png'))
  assert.equal(guardarMarcas(db, await prepararMarcas(db, [])).guardadas, 1)
  const marcas = marcasPublicas.get(associarMarcas(db, publicadas(db)))!
  assert.equal(marcas.size, 2)
  assert.equal(marcas.get('MEO'), marcas.get('Meo'))
  assert.ok(!marcas.has('meo'))
})
