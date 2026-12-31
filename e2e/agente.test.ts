import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { abrir } from '../src/server/db.ts'
import { alterar, obter, publicadas, publicarAutomaticamente, historico } from '../src/server/editorial.ts'
import { integrar } from '../src/server/recolha.ts'
import { anteriores, completarRecolha, concluida, preparar } from '../src/server/ronda.ts'
import { observar, endereco, fontesAtivas, permitido } from '../src/server/observacao.ts'
import { cruzar, prova, type Artigo } from '../src/server/provas.ts'
import { linhaPublica } from '../src/data/publico.ts'
import { arquivo } from '../src/server/arquivo.ts'
import { hoje } from '../src/data/registro.ts'
import { pistasPendentes } from '../src/server/pistas.ts'
import catalogo from '../docs/brechas-pt-fontes.json' with { type: 'json' }

const url = 'https://www.cnpd.pt/comunicacao-publica/noticias/decisao-credibom/'
const artigo: Artigo = {
  canal: 'F23',
  nome: 'CNPD',
  tipo: 'Oficial',
  titulo: 'Credibom confirma fuga de dados pessoais',
  corpo:
    'O Credibom confirmou uma fuga de dados pessoais de clientes de 15 de janeiro de 2025. Os dados expostos incluem nome, email e telefone.',
  url,
  data: hoje(),
}
const noticia = {
  ...arquivo[0],
  entidade: 'Credibom',
  setor: 'Finanças',
  data: '2025-01-15',
  titulo: 'Credibom e dados de clientes',
  factos: 'Foi notificado um incidente.',
  dados: ['Nome'],
  certeza: 'Alcance em análise',
  fontes: ['https://www.rtp.pt/noticias/economia/episodio-de-janeiro_n12345'],
}
function iniciar() {
  const db = abrir(':memory:')
  integrar(db, [], 'manual')
  const id = publicarAutomaticamente(db, noticia)!
  alterar(db, id, 1, 'editor', { acao: 'validar', conferido: true })
  return { db, id }
}
function simular(d: ReturnType<typeof iniciar>, a = artigo) {
  const registo = obter(d.db, d.id)!
  const p = prova(a, [registo], hoje())
  const resultados = [{ id: a.canal, nome: a.nome, selecionadas: [], falhou: false, lidas: 1 }]
  const revisoes = cruzar(p ? [p] : [], [registo], resultados)
  return {
    id: 'ronda-1',
    hora: '2026-12-30T12',
    inicio: new Date().toISOString(),
    revisoes,
    resultados,
    leituras: [],
  }
}
test('só produção tem um agendamento de duas em duas horas, fontes manuais e inativas não entram', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  assert.equal(config.crons, undefined)
  assert.deepEqual(Object.keys(config.schedules), ['recolha-editorial'])
  assert.deepEqual(Object.values(config.schedules), [
    { requestMethod: 'POST', schedule: '0 7-23/2 * * *', timezone: 'Europe/Lisbon', path: '/api/recolher' },
  ])
  assert.equal(permitido({ ...catalogo, execucao_automatica: false }), false)
  assert.equal(permitido({ ...catalogo, publicacao_automatica: false }), false)
  assert.equal(permitido({ ...catalogo, modo: 'SIMULACAO' }), false)
  assert.equal(permitido({ ...catalogo, periodicidade_horas: 1 }), false)
  assert.equal(permitido({ ...catalogo, fuso: 'UTC' }), false)
  assert.equal(permitido(catalogo, Date.parse(catalogo.inicio) - 1), false)
  const fontes = fontesAtivas()
  assert.ok(fontes.find((f) => f.id === 'F23'))
  assert.ok(fontes.find((f) => f.url === 'https://dyn.cncs.gov.pt/pt/noticias/'))
  assert.ok(!fontes.find((f) => f.formato === 'Manual' || f.ativa === false))
  assert.throws(() => fontesAtivas([fontes[0], fontes[0]]))
  assert.throws(() => fontesAtivas([{ ...fontes[0], url: 'https://127.0.0.1/admin' }]))
  for (const u of [
    '//site-externo.pt/pasta/noticia',
    'http://www.cnpd.pt/noticias/falsa',
    'https://user@www.cnpd.pt/artigo/oculto',
    '/avisos/contas.zip',
    '/artigos/documento.pdf',
    '/noticia/longo/?url=outro',
    '/api/ler-privado',
  ])
    assert.equal(endereco(u, url), undefined)
  assert.equal(endereco('/noticias/artigo/?utm_source=abc#x', url), 'https://www.cnpd.pt/noticias/artigo/')
})

test('mesma ficha volta a Por validar, mantém o histórico e não duplica', () => {
  const d = iniciar(),
    { db, id } = d
  const antes = obter(db, id)!
  const x = simular(d)
  const gravar = () => integrar(db, x.resultados, 'horária', false, x)
  assert.equal(gravar().atualizadas, 1)
  assert.equal(concluida(db, x.hora), true)
  const atual = obter(db, id)!
  assert.equal(atual.versao, 3)
  assert.equal(atual.estado, 'Por validar')
  assert.equal(atual.publicada, antes.publicada)
  assert.equal(atual.trabalho.data, antes.trabalho.data)
  assert.equal(atual.trabalho.certeza, 'Exposição confirmada')
  assert.deepEqual(atual.trabalho.fontes, [...noticia.fontes, url])
  assert.deepEqual(atual.trabalho.dados, ['Nome', 'Email', 'Telefone'])
  assert.deepEqual(anteriores(db, id).get(3)?.ficha, antes.trabalho)
  assert.equal(historico(db, id)[0].acao, 'Atualização automática')
  const publica = publicadas(db).find((f) => f.id === id)!
  assert.equal(linhaPublica(publica, 'https://brechas-pt.vercel.app').revista, '')
  assert.equal(linhaPublica(publica, 'https://brechas-pt.vercel.app').estado, 'Por validar')
  assert.equal(gravar().atualizadas, 0)
  assert.equal(simular(d).revisoes.length, 0)
  assert.equal(obter(db, id)?.versao, 3)
  const seguinte = simular(d, {
    ...artigo,
    corpo: artigo.corpo + ' Foram expostos dados pessoais, incluindo NIF.',
  })
  assert.equal(integrar(db, seguinte.resultados, 'horária', false, seguinte).atualizadas, 1)
  assert.equal(obter(db, id)?.versao, 4)
  assert.equal(obter(db, id)?.trabalho.fontes.length, 2)
  assert.equal(publicadas(db).filter((p) => p.entidade === 'Credibom').length, 1)
  db.close()
})
test('não altera um rascunho concorrente, uma retirada ou uma versão entretanto validada', () => {
  for (const acao of ['guardar', 'retirar', 'corrigir']) {
    const d = iniciar()
    const x = simular(d)
    alterar(d.db, d.id, 2, 'editor', {
      acao,
      conferido: true,
      motivo: 'decisão editorial',
      ficha: { ...noticia, titulo: 'Edição humana' },
    })
    const antes = obter(d.db, d.id)!
    const r = integrar(d.db, x.resultados, 'horária', false, x)
    assert.equal(r.atualizadas, 0)
    assert.deepEqual(obter(d.db, d.id), antes)
    assert.equal(
      pistasPendentes(d.db).some((p) => p.fonte === url),
      true,
    )
    d.db.close()
  }
})
test('coima da CNPD requer processo, entidade, episódio e valor explícito, preserva a anulação', () => {
  const d = iniciar()
  const a = {
    ...artigo,
    titulo: 'CNPD aplica coima ao Credibom',
    corpo:
      'A CNPD aplicou uma coima de 75 000,50 euros ao Credibom pela violação de dados pessoais de 15 de janeiro de 2025. Processo CNPD 2026/875.',
    data: '2026-10-20',
  }
  for (const mudanca of [
    { canal: 'F03', tipo: 'Imprensa' },
    { url: 'https://www.rtp.pt/um-artigo/' },
    { corpo: a.corpo.replace('75 000,50', '0') },
    { corpo: a.corpo.replace('15 de janeiro', '16 de janeiro') },
    { corpo: a.corpo.split('Processo')[0] },
    { corpo: a.corpo + ' Há ainda um valor de 100 euros.' },
  ])
    assert.equal(simular(d, { ...a, ...mudanca }).revisoes.length, 0)
  const x = simular(d, a)
  assert.equal(integrar(d.db, x.resultados, 'horária', false, x).atualizadas, 1)
  const linha = () =>
    linhaPublica(
      publicadas(d.db).find((f) => f.id === d.id)!,
      'https://brechas-pt.vercel.app',
    )
  assert.equal(linha().coima_eur, 75000.5)
  assert.equal(linha().coima_fonte, url)
  const anulada = simular(d, {
    ...a,
    url: url + 'recurso/',
    data: '2026-10-21',
    corpo: 'O tribunal anulou a coima do Credibom por violação de dados pessoais. Processo CNPD 2026/875.',
  })
  assert.equal(integrar(d.db, anulada.resultados, 'horária', false, anulada).atualizadas, 1)
  assert.equal(linha().coima_eur, null)
  assert.equal(linha().coima_estado, 'anulada')
  assert.equal(anteriores(d.db, d.id).get(4)?.ficha.sancao?.valor, '75000,50')
  d.db.close()
})
test('não confunde um rumor, uma negação, outro episódio ou a mesma agência com confirmação independente', () => {
  const d = iniciar()
  for (const corpo of [
    artigo.corpo.replace('15 de janeiro', '18 de abril'),
    'Não houve fuga de dados pessoais de clientes de 15 de janeiro de 2025.',
    artigo.corpo + ' Há uma alegada fuga.',
  ]) {
    assert.equal(simular(d, { ...artigo, corpo }).revisoes.length, 0)
  }
  const r = obter(d.db, d.id)!
  const provas = ['www.rtp.pt', 'eco.sapo.pt'].map((host) =>
    prova(
      {
        ...artigo,
        corpo: artigo.corpo + ' Lusa. ' + host,
        url: 'https://' + host + '/artigo/',
        tipo: 'Imprensa',
      },
      [r],
      hoje(),
    )!,
  )
  assert.equal(
    cruzar(provas, [r], [{ id: 'F23', nome: 'Jornal', lidas: 1, falhou: false, selecionadas: [] }]).length,
    0,
  )
  d.db.close()
})
test('só lê artigos elegíveis e reutiliza a leitura sem misturar destinos ou enviar credenciais', async (t) => {
  const fonte = fontesAtivas().find((f) => f.id === 'F23')!
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (u: string, op: RequestInit) => {
    urls.push(u)
    assert.equal(op.redirect, 'manual')
    assert.ok(!new Headers(op.headers).has('authorization'))
    return u === fonte.url
      ? new Response(
          '<html><a href="' +
            url +
            '">Credibom confirma fuga de dados pessoais</a><a href="//externo.pt/fuga-de-dados">Fuga de dados</a></html>',
        )
      : new Response(
          '<article><h1>' +
            artigo.titulo +
            '</h1><time datetime="' +
            hoje() +
            '"></time><p>' +
            artigo.corpo +
            '</p></article>',
          { headers: { etag: '"versao"' } },
        )
  })
  const a = await observar([], new Map(), Date.now(), [fonte])
  assert.equal(a.resultados[0].selecionadas.length, 1)
  const cache = new Map(a.leituras.map((c) => [c.chave, c]))
  await observar([], cache, Date.now(), [fonte])
  assert.deepEqual(urls, [fonte.url, url, fonte.url])
})
test('a base privada não fornece URLs de rascunhos ao agente', async (t) => {
  const d = iniciar()
  alterar(d.db, d.id, 2, 'editor', {
    acao: 'guardar',
    ficha: { ...noticia, fontes: ['https://www.cnpd.pt/noticia/rascunho-privado/'] },
  })
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (u: string) => {
    urls.push(u)
    return new Response('indisponível', { status: 503 })
  })
  const x = await preparar(d.db, 'teste')
  assert.ok(!urls.some((url) => url.includes('rascunho-privado')))
  assert.equal(x.revisoes.length, 0)
  d.db.close()
})

test('um novo comunicado oficial pode acrescentar a resposta sem confirmar uma exposição', () => {
  const d = iniciar()
  const a = {
    ...artigo,
    titulo: 'Credibom comunicou o incidente',
    corpo: 'O Credibom notificou a CNPD pelo incidente de segurança de 15 de janeiro de 2025.',
  }
  const x = simular(d, a)
  assert.equal(integrar(d.db, x.resultados, 'horária', false, x).atualizadas, 1)
  const r = obter(d.db, d.id)!
  assert.match(r.trabalho.resposta!, /comunicado à CNPD/)
  assert.equal(r.trabalho.certeza, noticia.certeza)
  assert.equal(r.estado, 'Por validar')
  assert.equal(simular(d, a).revisoes.length, 0)
  d.db.close()
})

test('uma alegação em investigação e um comunicado sobre duas entidades exigem avaliação humana', () => {
  const d = iniciar()
  const r = obter(d.db, d.id)!
  const investigacao = {
    ...r,
    trabalho: { ...r.trabalho, emInvestigacao: 'sim' as const, certeza: 'Exposição por confirmar' },
  }
  assert.equal(prova(artigo, [investigacao], hoje()), undefined)
  const outra = { ...r, id: 'outra', trabalho: { ...r.trabalho, entidade: 'EPAL' } }
  assert.equal(
    prova({ ...artigo, corpo: artigo.corpo + ' A EPAL também foi afetada.' }, [r, outra], hoje()),
    undefined,
  )
  d.db.close()
})

test('novos dados na publicação de origem só geram outra revisão se o conteúdo mudar', async (t) => {
  const fonte = fontesAtivas().find((f) => f.id === 'F23')!
  const d = iniciar()
  const r = obter(d.db, d.id)!
  const atual = { ...r, trabalho: { ...r.trabalho, fontes: [url] } }
  let artigos = 0
  t.mock.method(globalThis, 'fetch', async (u: string, op: RequestInit) => {
    if (u === fonte.url) return new Response('<a href="/ajuda">Ajuda</a>')
    assert.equal(u, url)
    artigos++
    if (artigos === 2) {
      assert.equal(new Headers(op.headers).get('if-none-match'), '"versao1"')
      return new Response(null, { status: 304 })
    }
    const corpo =
      artigos === 1
        ? 'O Credibom está a analisar o incidente de segurança de 15 de janeiro de 2025.'
        : artigo.corpo
    return new Response(
      '<article><h1>Incidente de segurança no Credibom</h1><p>' + corpo + '</p></article>',
      { headers: { etag: '"versao' + artigos + '"' } },
    )
  })
  const agora = Date.now()
  const cache = new Map()
  for (const deslocamento of [0, 3600000, 86400000, 172800000]) {
    const x = await observar([atual], cache, agora + deslocamento, [fonte])
    for (const l of x.leituras) cache.set(l.chave, l)
    assert.equal(x.revisoes.length, deslocamento === 172800000 ? 1 : 0)
  }
  assert.equal(artigos, 3)
  d.db.close()
})

test('só recupera informação anterior à revisão se a fonte oficial for nova e o episódio inequívoco', () => {
  const d = iniciar()
  const a = { ...artigo, data: '2025-01-16', primeiraLeitura: true }
  assert.equal(simular(d, a).revisoes.length, 1)
  for (const diferenca of [
    { primeiraLeitura: false },
    { url: noticia.fontes[0] },
    { corpo: artigo.corpo.replace('15 de janeiro', '16 de janeiro') },
    { data: '2025-01-14' },
  ])
    assert.equal(simular(d, { ...a, ...diferenca }).revisoes.length, 0)
  d.db.close()
})

test('seguimento assistido só acrescenta factos verificados à mesma versão pública e preserva o histórico', () => {
  const { db, id } = iniciar()
  const original = obter(db, id)!
  const campos = {
    fonte: url,
    versao: '2',
    conferido: 'sim',
    dados: 'Nome, Email',
    detecao: '2025-01-14',
    factos: 'A entidade esclareceu quais os registos consultados.',
    resposta: 'A entidade notificou a CNPD.',
    certeza: 'Exposição confirmada',
    entidade: 'Outra entidade',
    coimaValor: '999',
  }
  const completar = (extra: Partial<typeof campos> = {}) =>
    completarRecolha(db, id, 'editor', new URLSearchParams({ ...campos, ...extra }))
  for (const extra of [
    { conferido: '' },
    { factos: '' },
    { versao: '1' },
    { fonte: 'https://fora.pt/comunicados/novidade/' },
    { fonte: 'https://www.cnpd.pt/admin/noticias/' },
    { fonte: noticia.fontes[0] },
    { detecao: '2025-02-01' },
  ])
    assert.throws(() => completar(extra))
  assert.deepEqual(obter(db, id), original)
  completar()
  const nova = obter(db, id)!
  assert.equal(nova.estado, 'Por validar')
  assert.equal(nova.versao, 3)
  assert.equal(nova.publicada, original.publicada)
  assert.equal(nova.trabalho.entidade, original.trabalho.entidade)
  assert.equal(nova.trabalho.certeza, original.trabalho.certeza)
  assert.equal(nova.trabalho.sancao, original.trabalho.sancao)
  assert.deepEqual(nova.trabalho.dados, ['Nome', 'Email'])
  assert.deepEqual(nova.trabalho.fontes, [...noticia.fontes, url])
  assert.ok(nova.trabalho.factos.endsWith(original.trabalho.factos))
  assert.equal(nova.trabalho.detecao, campos.detecao)
  assert.deepEqual(anteriores(db, id).get(3)?.ficha, original.trabalho)
  assert.equal(historico(db, id)[0].autor, 'editor')
  assert.ok(publicadas(db).find((f) => f.id === id)?.automatica)
  assert.throws(() => completar())
  assert.throws(() => completar({ versao: '3', detecao: '' }))
  alterar(db, id, 3, 'editor', { acao: 'guardar', ficha: { ...nova.trabalho, titulo: 'Reservado' } })
  assert.throws(() => completar({ versao: '4', fonte: url + 'outra/', detecao: '' }))
  db.close()
})
