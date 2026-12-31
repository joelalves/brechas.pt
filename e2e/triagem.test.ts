import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { abrir, type Base } from '../src/server/db.ts'
import { hoje } from '../src/data/registro.ts'
import {
  alterar,
  criar,
  obter,
  painel,
  publicadas,
  publicarAutomaticamente,
} from '../src/server/editorial.ts'
import {
  arquivarPista,
  filaPistas,
  guardarPistas,
  pistasPendentes,
  analisarPistas,
  canaisPistas,
} from '../src/server/pistas.ts'
import { pistaPublica } from '../src/server/provas.ts'
import { observar, fontesAtivas, urlIndice, type Leitura } from '../src/server/observacao.ts'
import { anteriores, preparar, type Ronda } from '../src/server/ronda.ts'
import { integrar, relatorios } from '../src/server/recolha.ts'
import { arquivo } from '../src/server/arquivo.ts'

const dia = hoje()
const cnpd = 'https://www.cnpd.pt/comunicacao-publica/noticias/nota-triagem/'
const publico = 'https://www.publico.pt/' + dia.replaceAll('-', '/') + '/tecnologia/noticia/aviso-local'
const eco = 'https://eco.sapo.pt/noticias/incidente-local/'
const titulo = 'Exemplo confirma fuga de dados pessoais'
const texto =
  'A empresa portuguesa Exemplo confirmou uma fuga de dados pessoais em Portugal. Os dados expostos incluem email e telefone.'
const html = (p = texto, t = titulo) =>
  '<article><h1>' + t + '</h1><time datetime="' + dia + '"></time><p>' + p + '</p></article>'
const canal = (id: string) => fontesAtivas().find((f) => f.id === id)!
const item = (u: string) =>
  '<rss><channel><item><title>' +
  titulo +
  '</title><link>' +
  u +
  '</link><pubDate>' +
  dia +
  '</pubDate></item></channel></rss>'
const vazia = '<rss><channel></channel></rss>'
function iniciar(t: TestContext) {
  const db = abrir(':memory:')
  t.after(() => db.close())
  integrar(db, [], 'manual')
  const pendente = (u: string, id = 'F23') =>
    guardarPistas(db, [
      {
        id,
        nome: canal(id).nome,
        lidas: 1,
        selecionadas: [],
        falhou: false,
        pistas: [pistaPublica(u, dia, 'Texto privado que não pode ir para a IA')],
      },
    ])
  const paginas = new Map<string, string | number>([
    [cnpd, html()],
    [publico, html()],
    [
      eco,
      html(
        'A empresa portuguesa Exemplo comunicou uma fuga de dados pessoais em Portugal. Foram expostos dados pessoais, incluindo email e telefone.',
      ),
    ],
  ])
  const chamadas: string[] = []
  const ia = { estado: 200, pedidos: 0, opcao: 'review', corpos: [] as string[] }
  t.mock.method(globalThis, 'fetch', async (u: string, op: RequestInit) => {
    if (u === 'https://ai-gateway.vercel.sh/v1/chat/completions') {
      ia.pedidos++
      ia.corpos.push(String(op.body))
      if (ia.estado !== 200) return new Response(null, { status: ia.estado })
      const entradas = JSON.parse(JSON.parse(String(op.body)).messages[1].content)
      const content = JSON.stringify(
        Object.fromEntries(
          entradas.map((a: { id: string; fields: string[] }) => [
            a.id,
            a.fields.length ? a.fields.map((_, i) => i) : ia.opcao,
          ]),
        ),
      )
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] })
    }
    chamadas.push(u)
    if (new Headers(op.headers).has('authorization')) throw Error()
    const p = paginas.get(u) ?? (u === canal('F23').url ? '<a href="/">Início</a>' : vazia)
    return typeof p === 'number' ? new Response(null, { status: p }) : new Response(p)
  })
  let seq = 0
  const ler = async (ids = ['F23']): Promise<Ronda> => {
    const cache = new Map<string, Leitura>()
    if (seq)
      for (const row of db.prepare('SELECT dados FROM leituras_agente').all()) {
        const l = JSON.parse(String(row.dados))
        cache.set(l.chave, l)
      }
    const s = await observar(
      painel(db).filter((r) => !!r.publicada),
      cache,
      Date.now(),
      ids.map(canal),
      { pistas: filaPistas(db), ia: { token: 'simulado' } },
    )
    return { ...s, id: 'teste-' + ++seq, inicio: new Date().toISOString() }
  }
  const aplicar = (s: Ronda) => integrar(db, s.resultados, 'horária', false, s)
  return { db, pendente, paginas, chamadas, ia, ler, aplicar }
}
function validada(db: Base) {
  const f = {
    ...arquivo[0],
    entidade: 'Exemplo',
    titulo: 'Aviso sobre dados expostos',
    data: dia,
    dados: ['Email'],
    factos: 'Foi comunicado um incidente.',
    certeza: 'Exposição confirmada',
    fontes: ['https://www.exemplo.pt/comunicacao/aviso/'],
  }
  const id = publicarAutomaticamente(db, f)!
  alterar(db, id, 1, 'editor', { acao: 'validar', conferido: true })
  return id
}

test('retoma uma pista fora do índice e publica a notícia Por validar, uma só vez na mesma transação do arquivo', async (t) => {
  const { db, pendente, ler, aplicar, chamadas, ia } = iniciar(t)
  pendente(cnpd)
  const s = await ler()
  assert.equal(chamadas.filter((u) => u === cnpd).length, 1)
  assert.doesNotMatch(ia.corpos.join(''), /Texto privado/)
  assert.equal(s.resultados[0].selecionadas.length, 1)
  assert.equal(pistasPendentes(db).length, 1)
  db.exec(
    "CREATE TRIGGER travar BEFORE UPDATE OF arquivada ON pistas BEGIN SELECT RAISE(ABORT,'falha no arquivo'); END",
  )
  assert.throws(() => aplicar(s), /falha no arquivo/)
  assert.equal(
    painel(db).some((r) => r.trabalho.entidade === 'Exemplo'),
    false,
  )
  assert.equal(pistasPendentes(db).length, 1)
  db.exec('DROP TRIGGER travar')
  const r = aplicar(s)
  assert.equal(r.publicadas, 1)
  assert.deepEqual(r.triagemPistas, {
    analisadas: 1,
    arquivadas: 1,
    pendentes: 0,
    associadas: 1,
    ligadas: 1,
    irrelevantes: 0,
    semNovidade: 0,
  })
  assert.equal(painel(db).find((r) => r.trabalho.entidade === 'Exemplo')!.estado, 'Por validar')
  assert.equal(pistasPendentes(db).length, 0)
  assert.equal(aplicar(await ler()).publicadas, 0)
  assert.equal(ia.pedidos, 1)
  assert.equal(publicadas(db).filter((r) => r.entidade === 'Exemplo').length, 1)
  assert.doesNotMatch(JSON.stringify(relatorios(db)), /Texto privado|nota-triagem|simulado/)
})

test('Público é lido no original, aguarda uma fonte independente e cruza a prova em cache na ronda seguinte', async (t) => {
  const { db, paginas, ler, aplicar, chamadas, ia } = iniciar(t)
  paginas.set(urlIndice(canal('F45')), item(publico))
  const ids = ['F45', 'F03']
  const r = aplicar(await ler(ids))
  assert.equal(r.publicadas, 0)
  assert.equal(r.triagemPistas?.pendentes, 1)
  paginas.set(urlIndice(canal('F45')), vazia)
  paginas.set(urlIndice(canal('F03')), item(eco))
  const depois = aplicar(await ler(ids))
  assert.equal(depois.publicadas, 1)
  assert.equal(depois.triagemPistas?.associadas, 1)
  assert.equal(chamadas.filter((u) => u === publico).length, 1)
  assert.equal(ia.pedidos, 2)
  assert.deepEqual(
    new Set(publicadas(db).find((r) => r.entidade === 'Exemplo')!.fontes),
    new Set([publico, eco]),
  )
})

test('atualiza uma ficha validada, mantém versão, arquiva a repetição sem nova revisão', async (t) => {
  const { db, pendente, paginas, ler, aplicar } = iniciar(t)
  const id = validada(db)
  const noticia = html(texto.replace('em Portugal', 'em Portugal de ' + dia))
  paginas.set(cnpd, noticia)
  pendente(cnpd)
  const r = aplicar(await ler())
  assert.equal(r.atualizadas, 1)
  assert.equal(r.publicadas, 0)
  assert.equal(r.triagemPistas?.associadas, 1)
  assert.equal(obter(db, id)?.estado, 'Por validar')
  assert.deepEqual(anteriores(db, id).get(3)?.ficha.dados, ['Email'])
  assert.deepEqual(obter(db, id)?.trabalho.dados, ['Email', 'Telefone'])
  alterar(db, id, 3, 'editor', { acao: 'validar', conferido: true })
  const repetida = cnpd + 'repetida/'
  paginas.set(repetida, noticia)
  pendente(repetida)
  const segundo = aplicar(await ler())
  assert.equal(segundo.atualizadas, 0)
  assert.equal(segundo.triagemPistas?.semNovidade, 1)
  assert.equal(obter(db, id)?.versao, 4)
  assert.equal(obter(db, id)?.estado, 'Publicada')
})

test('falhas, revisão ambígua e crédito insuficiente nunca resolvem a pista, um irrelevante inequívoco é arquivado', async (t) => {
  const { db, pendente, paginas, ia, ler, aplicar, chamadas } = iniciar(t)
  for (const u of [cnpd, cnpd + 'aviso/', cnpd + 'privado/']) pendente(u)
  paginas.set(cnpd, 503)
  paginas.set(
    cnpd + 'aviso/',
    html(
      'Uma notícia sobre um possível incidente de segurança em Portugal sem confirmação independente.',
      'Alegação de fuga de dados',
    ),
  )
  paginas.set(
    cnpd + 'privado/',
    html(
      'Sem relação com qualquer incidente. Guia geral de formação sobre dados pessoais.',
      'Proteção de dados pessoais',
    ),
  )
  ia.estado = 402
  assert.equal(aplicar(await ler()).triagemPistas?.arquivadas, 0)
  ia.estado = 200
  const r = aplicar(await ler())
  assert.equal(r.triagemPistas?.pendentes, 3)
  assert.equal(r.triagemPistas?.arquivadas, 0)
  const extra = cnpd + 'informacao/'
  paginas.set(
    extra,
    html(
      'Guia de boas práticas para profissionais sobre proteção de dados pessoais.',
      'Proteção de dados pessoais',
    ),
  )
  pendente(extra)
  ia.opcao = 'irrelevant'
  const fim = aplicar(await ler())
  assert.equal(fim.triagemPistas?.irrelevantes, 1)
  assert.equal(fim.triagemPistas?.pendentes, 3)
  assert.ok(!pistasPendentes(db).some((p) => p.fonte === extra))
  assert.equal(chamadas.filter((u) => u === extra).length, 1)
})

test('um comunicado arquivado sem evidência é acompanhado fora do índice e pode originar uma notícia', async (t) => {
  const { db, pendente, paginas, ler, aplicar, ia } = iniciar(t)
  pendente(cnpd)
  const noticia = html(
    'A análise realizada não identificou evidências de acessos indevidos a dados pessoais dos cidadãos.',
    'Comunicado sobre incidente de segurança',
  )
  paginas.set(cnpd, noticia)
  const inicial = aplicar(await ler())
  assert.equal(inicial.triagemPistas?.semEvidencia, 1)
  assert.equal(inicial.triagemPistas?.pendentes, 0)
  assert.equal(ia.pedidos, 1)
  const igual = aplicar(await ler())
  assert.equal(igual.triagemPistas?.pendentes, 0)
  assert.equal(ia.pedidos, 1)
  paginas.set(cnpd, 503)
  assert.equal(aplicar(await ler()).triagemPistas?.reabertas, undefined)
  assert.equal(filaPistas(db).acompanhadas.length, 1)
  paginas.set(cnpd, html())
  ia.estado = 503
  assert.equal(aplicar(await ler()).triagemPistas?.reabertas, undefined)
  assert.equal(filaPistas(db).acompanhadas.length, 1)
  ia.estado = 200
  const nova = aplicar(await ler())
  assert.equal(nova.triagemPistas?.reabertas, 1)
  assert.equal(nova.triagemPistas?.associadas, 1)
  assert.equal(nova.publicadas, 1)
  assert.equal(painel(db).find((r) => r.trabalho.fontes.includes(cnpd))?.estado, 'Por validar')
  assert.equal(filaPistas(db).acompanhadas.length, 0)
  assert.equal(aplicar(await ler()).publicadas, 0)
})

test('uma decisão humana durante a leitura prevalece e um rascunho nunca é publicado', async (t) => {
  const { db, pendente, ler, aplicar, paginas } = iniciar(t)
  pendente(cnpd)
  const s = await ler()
  assert.equal(arquivarPista(db, pistasPendentes(db)[0].id), true)
  assert.equal(aplicar(s).publicadas, 0)
  const url = cnpd + 'nova/'
  const id = criar(
    db,
    { ...arquivo[0], entidade: 'Exemplo Portugal', data: dia, fontes: ['https://exemplo.pt/original/'] },
    'editor',
  )
  paginas.set(url, html())
  pendente(url)
  const r = aplicar(await ler())
  assert.equal(r.publicadas, 0)
  assert.equal(obter(db, id)?.estado, 'Rascunho')
  assert.equal(r.triagemPistas?.pendentes, 1)
})

test('o leitor efetivo recupera a BD antiga e não abre endereços externos, de acórdãos ou de canais errados', async (t) => {
  const { db, pendente, chamadas } = iniciar(t)
  pendente(cnpd)
  pendente('https://www.tribunalconstitucional.pt/tc/acordaos/20260001.html', 'F31')
  pendente('https://www.cnpd.pt/admin/dados-privados/')
  pendente('https://outro.invalid/noticias/indevida/')
  pendente(eco, 'F45')
  db.prepare('DELETE FROM triagem_pistas WHERE id=(SELECT id FROM pistas WHERE fonte=?)').run(cnpd)
  const s = await preparar(db, 'operacao')
  assert.ok(chamadas.includes(cnpd))
  assert.ok(
    !chamadas.some(
      (u) =>
        u.includes('20260001') || u.includes('dados-privados') || u.includes('outro.invalid') || u === eco,
    ),
  )
  assert.ok(s.triagem)
})

test('uma discussão associada à fonte exata já publicada é arquivada sem consultar o destino externo', async (t) => {
  const { db, ler, aplicar, chamadas } = iniciar(t)
  validada(db)
  const hn = canaisPistas.find((c) => c.grupo === 'hn' && !c.prefixo)!
  const r = analisarPistas(
    hn,
    [
      {
        _tags: ['story'],
        objectID: '11',
        title: 'Data breach in Portugal',
        url: 'https://www.exemplo.pt/comunicacao/aviso/?utm_source=hn',
        created_at: dia,
      },
    ],
    Date.now(),
  )
  guardarPistas(db, [r])
  assert.equal(aplicar(await ler()).triagemPistas?.associadas, 1)
  assert.ok(!chamadas.some((u) => u.includes('exemplo.pt') || u.includes('ycombinator.com')))
  assert.equal(pistasPendentes(db).length, 0)
})

test('uma fonte oficial pode preencher medidas e deteção da nova ficha, sem confundir a data de publicação', async (t) => {
  const { db, pendente, paginas, ler, aplicar } = iniciar(t)
  const ontem = new Date(Date.parse(dia) - 86400000).toISOString().slice(0, 10)
  pendente(cnpd)
  paginas.set(cnpd, html(texto + ' A Exemplo notificou a CNPD. O incidente foi detetado em ' + ontem + '.'))
  assert.equal(aplicar(await ler()).publicadas, 1)
  const f = publicadas(db).find((r) => r.entidade === 'Exemplo')!
  assert.equal(f.data, dia)
  assert.equal(f.detecao, ontem)
  assert.match(f.resposta!, /CNPD/)
  assert.match(f.factos, /Email/)
})

test('um editor altera a versão durante a análise de uma pista redundante e a referência fica pendente', async (t) => {
  const { db, pendente, paginas, ler, aplicar } = iniciar(t)
  const id = validada(db)
  pendente(cnpd)
  paginas.set(
    cnpd,
    html(texto.replace('em Portugal', 'em Portugal de ' + dia).replace('email e telefone', 'email')),
  )
  const s = await ler()
  assert.equal(s.triagem?.semNovidade.size, 1)
  const f = obter(db, id)!.trabalho
  alterar(db, id, 2, 'editor', { acao: 'guardar', ficha: { ...f, titulo: 'Título revisto à mão' } })
  const r = aplicar(s)
  assert.equal(r.triagemPistas?.arquivadas, 0)
  assert.equal(r.triagemPistas?.pendentes, 1)
  assert.equal(obter(db, id)?.estado, 'Rascunho')
})
