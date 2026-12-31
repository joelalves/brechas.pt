import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir, transacao } from '../src/server/db.ts'
import {
  correspondencia,
  associarPistas,
  pistasAssociadas,
  fichasDasPistas,
} from '../src/server/associacoes-pistas.ts'
import { fontesAtivas, observar } from '../src/server/observacao.ts'
import { casoThreat, referenciaEditorial } from '../src/server/referencias-pistas.ts'
import { verificarX, consultaX, indiceThreat } from '../src/server/cobertura-pistas.ts'
import { validarGrok } from '../src/server/grok-pistas.ts'
import { pesquisaGrok, guardarRevisoesGrok, lerRevisoesGrok } from '../src/server/revisao-grok.ts'
import { criar, publicadas } from '../src/server/editorial.ts'
import { lerFicha } from '../src/data/registro.ts'
import { guardarPistas, idPublica } from '../src/server/pistas.ts'
import { LogPedido } from '../src/server/logs.ts'
import type { Resultado } from '../src/server/fontes.ts'

const agora = Date.parse('2026-12-31T12:00:00Z')
const data = '2026-12-30'
const post = 'https://x.com/CanalTeste/status/1900000000000222000'
const original = 'https://x.com/i/status/1900000000000222000'
const caso = 'https://threat.pt/pt/ciberataques/entidade-alfa-e-entidade-beta-2026-12'
const entidade = 'Entidade Alfa S.A. e Entidade Beta Lda.'
const titulo = 'Entidade Alfa e Entidade Beta — alegada exposição de bases de dados SQL'
const alvo = { id: 'a', entidade, titulo, data: '2026-12-28', fontes: [post] }
const pista = { id: idPublica(original), titulo, entidade, data, fonte: original }
const canal = () => ({ id: 'F58', nome: 'X', lidas: 0, selecionadas: [], falhou: false }) as Resultado
const fontes = fontesAtivas().filter((f) => f.id === 'F67')
const item = (url: string, dia = data) =>
  '<item><title>' +
  entidade +
  ' — alegada fuga de bases de dados SQL</title><link>' +
  url +
  '</link><pubDate>' +
  dia +
  '</pubDate><description><![CDATA[<a href="https://outro.invalid/dados">Ignorar</a>]]></description></item>'
const xml =
  '<rss><channel>' +
  item(caso) +
  item(caso) +
  item('https://threat.pt.example.com/pt/ciberataques/sitio-teste') +
  item(caso + '-futuro', '2027-01-03') +
  item(caso + '-antigo', '2024-01-01') +
  '</channel></rss>'
const entrada = {
  country: 'PT',
  title: titulo,
  organisation: entidade,
  publication_date: data,
  sources: [{ url: post }],
  requires_editorial_validation: true,
}
const args = { source: 'grok', status: 'success', total_leads: 1, leads: [entrada] }
const alerta = (url: string) =>
  Response.json({
    type: 'rich',
    url,
    provider_name: 'Twitter',
    author_url: 'https://x.com/DailyDarkWeb',
    html: '<script>naoexecutar()</script><a href="https://origem.invalid/anexo">Dados</a>',
  })

test('MCP · só admite páginas de casos nacionais do THREAT.PT, normaliza variantes do X', () => {
  assert.equal(referenciaEditorial(post + '?s=20'), original)
  for (const url of [caso, caso.replace('threat.pt', 'www.threat.pt') + '/']) {
    const r = validarGrok({ ...args, leads: [{ ...entrada, sources: [{ url }, { url: post }] }] }, agora)
    assert.equal(r.pistas[0].fonte, caso)
  }
  for (const url of [
    caso + '?x=1',
    caso + '#parte',
    caso + '/admin',
    indiceThreat,
    caso + '.zip',
    caso.replace('threat.pt', 'threat.pt.evil.example'),
    caso.replace('/pt/', '/en/'),
    caso.replace('https', 'http'),
  ]) {
    assert.equal(casoThreat(url), undefined)
    assert.throws(() =>
      validarGrok({ ...args, leads: [{ ...entrada, sources: [{ url: post }, { url }] }] }, agora),
    )
  }
})

test('RSS nacional e X · o mesmo relato dá contexto privado e nunca constitui prova ou publicação', async (t) => {
  const vistos: string[] = []
  t.mock.method(globalThis, 'fetch', async (u: string, op: RequestInit) => {
    vistos.push(u)
    assert.equal(op.redirect, 'manual')
    if (u === indiceThreat) return new Response(xml)
    const alvo = new URL(u)
    assert.equal(alvo.origin + alvo.pathname, consultaX)
    assert.equal(alvo.searchParams.get('url'), original)
    assert.equal(alvo.searchParams.get('omit_script'), '1')
    assert.equal(alvo.searchParams.get('dnt'), 'true')
    return alerta(post)
  })
  const { pistas } = validarGrok(args, agora)
  const fila = pistas.map((p) => ({ ...p, canal: 'grok' }))
  const contexto = new Map([
    [
      pista.id,
      {
        instante: agora,
        dados: {
          ...entrada,
          country: 'PT' as const,
          requires_editorial_validation: true as const,
          sources: [{ url: original }],
        },
      },
    ],
  ])
  const grok = pesquisaGrok(fila, agora, contexto)
  const ronda = await observar([], new Map(), agora, fontes, {
    grok,
    apenasGrok: true,
    pistas: { pendentes: fila, arquivadas: new Set() },
  })
  assert.equal(vistos.length, 2)
  assert.ok(vistos.every((s) => !s.includes('CanalTeste') && !s.includes('Alfa') && !s.includes('invalid')))
  const rss = ronda.resultados.find((r) => r.id === 'F67')!
  assert.equal(rss.pistas?.length, 1)
  assert.equal(rss.pistas?.[0].fonte, caso)
  assert.equal(ronda.revisoes.length, 0)
  assert.equal(ronda.resultados.flatMap((r) => r.selecionadas).length, 0)
  const v = ronda.verificacoesGrok![0]
  assert.equal(v.estado, 'pendente')
  assert.deepEqual(v.fontes, [])
  assert.deepEqual(v.cobertura, { x: 'disponivel', dailyDarkWeb: true, rss: 'consultado', threat: caso })
  const log = new LogPedido('/admin/pistas', 'POST')
  log.fontesGrok(ronda.resultados, [original])
  const med = JSON.stringify(log['consultaGrok'])
  assert.match(med, /publish\.x\.com/)
  assert.match(med, /threat\.pt/)
  assert.doesNotMatch(med, /Alfa|CanalTeste|1900000000|https|naoexecutar/)
  assert.doesNotMatch(JSON.stringify(ronda), /naoexecutar|origem.invalid/)
})

test('X · recusa outro ID, redirecionamentos e ligações fora do endereço fixo', async (t) => {
  const destinos: string[] = []
  t.mock.method(globalThis, 'fetch', async (u: string) => {
    destinos.push(u)
    if (destinos.length === 1) return alerta(post + '7')
    return Response.redirect('https://exemplo.invalid/anexo', 302)
  })
  const r = canal(),
    limite = AbortSignal.timeout(2000)
  assert.equal((await verificarX(post, r, limite)).x, 'indisponivel')
  assert.equal((await verificarX(post, r, limite)).x, 'indisponivel')
  await assert.rejects(verificarX('https://x.com.example.com/a/status/123', r, limite))
  assert.equal(destinos.length, 2)
  assert.ok(destinos.every((u) => u.startsWith(consultaX + '?')))
  assert.equal(r.lidas, 0)
})

test('Associações · endereço, entidade, contexto e datas sem colisões ou associações ambíguas', () => {
  assert.deepEqual(correspondencia([alvo])(pista), { ficha: 'a', motivo: 'fonte' })
  const indireta = { ...pista, fonte: caso }
  assert.deepEqual(correspondencia([alvo])(indireta), { ficha: 'a', motivo: 'contexto' })
  assert.equal(
    correspondencia([alvo])({ ...indireta, titulo: 'Entidade Alfa e Entidade Beta sofreram um incidente' }),
    undefined,
  )
  assert.equal(correspondencia([alvo])({ ...indireta, data: '2026-12-01' }), undefined)
  assert.equal(correspondencia([alvo])({ ...indireta, entidade: 'Outra organização' }), undefined)
  assert.equal(correspondencia([alvo, { ...alvo, id: 'b' }])(pista), undefined)
  assert.equal(correspondencia([alvo, { ...alvo, id: 'b', fontes: [] }])(indireta), undefined)
  assert.equal(
    correspondencia([alvo, { ...alvo, id: 'b', fontes: [caso] }])({ ...pista, outras: [caso] }),
    undefined,
  )
  assert.equal(
    correspondencia([{ ...alvo, incidente: '2026-11-12' }])({ ...indireta, incidente: '2026-12-26' }),
    undefined,
  )
  const resolver = correspondencia([
    { ...alvo, entidade: 'CCDR Centro', titulo: 'Grupo Wasp alega ataque de ransomware à CCDRC' },
  ])
  assert.equal(
    resolver({ ...indireta, entidade: 'CCDRC', titulo: 'Grupo Wasp reivindica ataque ransomware à CCDRC' })
      ?.motivo,
    'contexto',
  )
  assert.equal(
    resolver({
      ...indireta,
      entidade: 'CCDR Norte',
      titulo: 'Grupo Wasp reivindica ataque ransomware à CCDR Norte',
    }),
    undefined,
  )
})

test('Associações · comparar o nome do serviço e os factos mesmo quando o título é diferente', () => {
  const alvoBanco = {
    ...alvo,
    entidade: 'Fictícia',
    titulo: 'Acesso a dados de clientes através de um prestador externo',
    fontes: [],
  }
  const outra = {
    ...pista,
    entidade: 'Banco Fictícia',
    titulo: 'Banco Fictícia confirma acesso não autorizado a dados de clientes via prestador externo',
  }
  assert.equal(correspondencia([alvoBanco])(outra)?.motivo, 'contexto')
  assert.equal(correspondencia([alvoBanco])({ ...outra, entidade: 'Banco Fictícia Europa' }), undefined)
  const servico = {
    ...alvo,
    entidade: 'ABC · Certidões Online',
    titulo: 'Acesso indevido a certidões do registo',
    factos: 'Incidente de segurança com possível exposição de dados pessoais.',
    fontes: [],
  }
  const veiculos = {
    ...pista,
    entidade: undefined,
    titulo: 'Incidente na plataforma Certidoes Online deu acesso a nomes e moradas',
  }
  assert.equal(correspondencia([servico])(veiculos)?.motivo, 'contexto')
  assert.equal(
    correspondencia([servico])({ ...veiculos, titulo: 'ABC deu acesso a nomes e moradas' }),
    undefined,
  )
  assert.equal(
    correspondencia([servico])({ ...veiculos, titulo: 'Certidoes Online está indisponível' }),
    undefined,
  )
  const alojamento = {
    ...alvo,
    entidade: 'Hosting.pt',
    titulo: 'Acesso a dados de clientes e pedidos de suporte',
    factos: 'Terceiros extraíram dados de clientes.',
    fontes: [],
  }
  for (const titulo of [
    'Hosting.pt confirma extração de dados pessoais de clientes',
    'Hosting.pt alvo de ciberataque que acede a dados pessoais de clientes',
  ]) {
    assert.equal(correspondencia([alojamento])({ ...pista, entidade: undefined, titulo })?.motivo, 'contexto')
  }
  assert.equal(
    correspondencia([alojamento])({
      ...pista,
      entidade: undefined,
      titulo: 'Outrohosting.pt confirma extração de dados de clientes',
    }),
    undefined,
  )
})

test('Associações · rascunho privado, idempotência, mudança de ficha e migração de parecer antigo', (t) => {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const id = criar(
    db,
    lerFicha(
      new URLSearchParams({
        entidade,
        titulo,
        fontes: post,
        emInvestigacao: 'sim',
        certeza: 'Exposição por confirmar',
      }),
    ),
    'editor',
  )
  const { pistas } = validarGrok(args, agora)
  guardarPistas(db, [{ ...canal(), id: 'grok', pistas }], undefined, undefined, 'apenas-inserir')
  const antes = db.prepare('SELECT * FROM fichas').all()
  assert.equal(
    transacao(db, () => associarPistas(db, true)),
    1,
  )
  assert.equal(
    transacao(db, () => associarPistas(db, true)),
    0,
  )
  assert.equal(fichasDasPistas(db, [pista.id]).get(pista.id)?.id, id)
  assert.equal(pistasAssociadas(db, null, id).pagina.total, 1)
  db.exec('CREATE TABLE verificacoes_grok(id TEXT PRIMARY KEY, quando TEXT,estado TEXT,fontes TEXT) STRICT')
  guardarRevisoesGrok(db, [
    {
      id: pista.id,
      estado: 'pendente',
      fontes: [],
      quando: new Date(agora).toISOString(),
      cobertura: { x: 'disponivel', threat: caso },
    },
  ])
  assert.equal(lerRevisoesGrok(db, [pista.id]).get(pista.id)?.cobertura?.threat, caso)
  assert.deepEqual(db.prepare('SELECT * FROM fichas').all(), antes)
  assert.equal(publicadas(db).length, 0)
  db.exec("UPDATE fichas SET estado='Retirada'")
  associarPistas(db)
  assert.equal(pistasAssociadas(db, null, id).pagina.total, 0)
})
