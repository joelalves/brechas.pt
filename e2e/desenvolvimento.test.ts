import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  categorias,
  categoriaDe,
  dadosParaFiltro,
  dadosEmDestaque,
  detetarCategorias,
} from '../src/data/categorias.ts'
import { caminho, lerCaminho } from '../src/data/rotas.ts'
import { filtrar } from '../src/data/registro.ts'
import { guiaDe } from '../src/data/guias.ts'
import { armazenamentoDev, dominioDev } from '../src/server/ambiente.ts'
import { amostra } from '../scripts/amostra.ts'
import { replicar } from '../scripts/replica-dev.ts'
import { linhaPublica } from '../src/data/publico.ts'
import { abrir } from '../src/server/db.ts'
import { obter, publicadas, alterar } from '../src/server/editorial.ts'

const origem = 'https://brechas-pt.vercel.app'
const exemplo = {
  ...amostra[0],
  id: 'caso-teste',
  publicada: '2026-01-01',
  revista: '2026-12-01T10:00:00.000Z',
}
test('filtros portugueses, ligações partilháveis, guias e sinónimos sem duplicação', () => {
  const termos = [
    'Username',
    'Correspondência eletrónica',
    'Dados fiscais',
    'Denúncias',
    'Endereço IP',
    'Assinatura',
  ]
  for (const [i, c] of categorias.entries()) {
    const lista = [{ ...exemplo, dados: [termos[i]] }]
    const p = new URLSearchParams({ dados: c.nome })
    assert.equal(categoriaDe(termos[i])?.id, c.id)
    assert.equal(guiaDe(termos[i])?.id, c.id)
    assert.equal(lerCaminho(new URL(caminho(p), origem), lista)?.get('dados'), c.nome)
    assert.equal(lerCaminho(new URL(caminho(p), origem), [])?.get('dados'), c.nome)
    assert.deepEqual(filtrar(lista, p), lista)
    assert.deepEqual(filtrar(lista, new URLSearchParams({ dados: termos[i] })), lista)
    assert.deepEqual(filtrar([{ ...exemplo, dados: ['Dados por especificar'], factos: c.nome }], p), [])
  }
  const dados = ['Nome', 'Email', 'Localização']
  assert.deepEqual(dadosEmDestaque(dados, 'IP ou localização'), ['Localização', 'Nome', 'Email'])
  assert.deepEqual(dados, ['Nome', 'Email', 'Localização'])
  assert.deepEqual(dadosParaFiltro(['Localização', 'Endereço IP']), [
    'Localização',
    'IP ou localização',
    'Endereço IP',
  ])
})
test('a recolha distingue exposições, avisos e sanções à empresa', () => {
  assert.deepEqual(
    detetarCategorias(
      'Foram expostos nomes de utilizador, mensagens privadas, rendimentos, dados de denúncias, endereços IP e assinaturas.',
    ),
    categorias.map((c) => c.nome),
  )
  for (const frase of [
    'A empresa exclui a exposição. Não foram expostos endereços IP.',
    'A empresa alerta para mensagens privadas com o nome de utilizador.',
    'Dados expostos. A empresa pode sofrer sanções.',
    'Foram expostos documentos pendentes de assinatura.',
    'Os dados expostos incluem o saldo de pontos.',
    'O acesso a assinaturas de serviço foi reposto.',
  ])
    assert.deepEqual(detetarCategorias(frase), [])
})
test('apenas a branch dev em Preview, com edição própria e sem credenciais de produção, pode abrir a réplica', () => {
  const env = {
    VERCEL_ENV: 'preview',
    VERCEL_GIT_COMMIT_REF: 'dev',
    VERCEL_BRANCH_URL: 'dev-test.vercel.app',
    BRECHAS_DEV_EDICAO: 'v1',
    BRECHAS_DEV_BLOB_STORE_ID: 'store_teste',
  }
  assert.deepEqual(armazenamentoDev(env), { ficheiro: 'brechas-pt-dev/v1.sqlite', storeId: 'store_teste' })
  assert.equal(dominioDev(env), 'https://dev-test.vercel.app')
  for (const alteracao of [
    { VERCEL_ENV: 'production' },
    { VERCEL_GIT_COMMIT_REF: 'tarefa' },
    { BRECHAS_DEV_EDICAO: '../outra' },
    { BRECHAS_DEV_BLOB_STORE_ID: '' },
    { BLOB_STORE_ID: 'store_prod' },
    { BLOB_READ_WRITE_TOKEN: 'prod' },
    { BRECHAS_ADMIN_PASSWORD: 'prod' },
    { CRON_SECRET: 'prod' },
  ])
    assert.equal(armazenamentoDev({ ...env, ...alteracao }), null)
})
test('só se copiam os campos públicos e uma página incoerente interrompe a cópia', async () => {
  const linha = linhaPublica(exemplo, origem)
  const ler = async (p: string) => {
    if (p === '/dados/registo.json') return JSON.stringify([linha])
    if (p === '/dados/acompanhamento.json') return '[]'
    if (p === '/rss.xml') return '<rss><channel/></rss>'
    if (p === '/?pagina=1')
      return '<a href="/brecha/caso-teste" data-publicada="2026-12-22T11:10:01.123Z">Notícia</a>'
    assert.equal(p, '/brecha/caso-teste')
    return (
      '<article class="story"><h1>' +
      linha.titulo +
      '</h1><div class="copy"><p>Factos &amp; fontes</p><p>Impacto</p><section class="now"><ol><li>Agir</li></ol></section><ul><li>Empresa</li></ul><ul><li>Utilizador</li></ul><ol class="sources">' +
      linha.fontes.map((f) => '<li><a href="' + f + '">Fonte</a></li>').join('') +
      '</ol></div></article>'
    )
  }
  const { dados } = await replicar(ler)
  const db = abrir(':memory:')
  try {
    db.deserialize(dados)
    assert.equal(publicadas(db)[0].publicada, '2026-12-22T11:10:01.123Z')
    assert.equal(publicadas(db)[0].factos, 'Factos & fontes')
    assert.deepEqual(linhaPublica(publicadas(db)[0], origem), linha)
    assert.equal(obter(db, linha.id)?.estado, 'Publicada')
    for (const t of ['contas', 'sessoes', 'tentativas'])
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ' + t).get()!.n, 0)
    assert.ok(!dados.includes('confidencial'))
    alterar(db, linha.id, 1, 'editor', {
      acao: 'retirar',
      motivo: 'Teste da réplica isolada para desenvolvimento',
    })
    assert.equal(publicadas(db).length, 0)
  } finally {
    db.close()
  }
  await assert.rejects(replicar(async (p) => (p.startsWith('/brecha/') ? '' : ler(p))))
  const moderna = (await ler('/brecha/caso-teste')).replace(
    '<p>Factos &amp; fontes</p><p>Impacto</p>',
    '<p data-campo="factos"><strong data-destaque="sim">Factos</strong> &amp; fontes.</p>' +
      '<p data-campo="factos">Segundo parágrafo.</p><p data-campo="impacto">Impacto</p>' +
      '<ol class="cronologia"><li><time datetime="2026-12-23"></time>' +
      '<div data-marco><span>Nova informação.</span><a href="' +
      exemplo.fontes[0] +
      '">Fonte</a></div></li></ol>' +
      '<h2>Resposta da entidade</h2><p data-campo="resposta">Resposta.</p><p data-campo="resposta">Fim.</p>',
  )
  const copiar = (artigo: string) => replicar(async (p) => (p.startsWith('/brecha/') ? artigo : ler(p)))
  const nova = await copiar(moderna)
  const replica = abrir(':memory:')
  try {
    replica.deserialize(nova.dados)
    const [f] = publicadas(replica)
    assert.equal(f.factos, 'Factos & fontes.\n\nSegundo parágrafo.')
    assert.equal(f.impacto, 'Impacto')
    assert.equal(f.resposta, 'Resposta.\n\nFim.')
    assert.deepEqual(f.destaques, ['Factos'])
    assert.deepEqual(f.marcos, [{ dia: '2026-12-23', texto: 'Nova informação.', fonte: exemplo.fontes[0] }])
    assert.deepEqual(linhaPublica(f, origem), linha)
  } finally {
    replica.close()
  }
  await assert.rejects(copiar(moderna.replace('data-campo="impacto"', '')))
  await assert.rejects(
    replicar(async (p) =>
      p === '/dados/registo.json'
        ? JSON.stringify([{ ...linha, trabalho: 'confidencial', contas: ['editor'] }])
        : ler(p),
    ),
  )
})
