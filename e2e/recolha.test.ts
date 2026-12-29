import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arquivo } from '../src/server/arquivo.ts'
import { amostra } from '../scripts/amostra.ts'
import { abrir } from '../src/server/db.ts'
import { alterar, criar, historico, obter, painel, publicadas } from '../src/server/editorial.ts'
import { analisar, canais } from '../src/server/fontes.ts'
import { integrar, relatorios } from '../src/server/recolha.ts'

const agora = Date.parse('2025-08-03T11:40:00Z')
const titulo = 'Credibom confirma que ciberataque a prestador externo expôs informação de clientes'
const link = 'https://www.rtp.pt/noticias/economia/incidente-de-teste_n1111'
const noticia = (
  t = titulo,
  url = link,
  resumo = 'A empresa confirmou o acesso não autorizado a dados de clientes.',
  data = 'Fri, 01 Aug 2025 13:15:00 GMT',
) =>
  '<item><title><![CDATA[' +
  t +
  ']]></title><link>' +
  url +
  '</link><description><![CDATA[<p>' +
  resumo +
  '</p>]]></description><pubDate>' +
  data +
  '</pubDate></item>'
const xml = (items: string) => '<rss version="2.0"><channel>' + items + '</channel></rss>'
const rtp = () => analisar(canais[1], xml(noticia()), agora)
const eco = () =>
  analisar(
    canais[2],
    xml(
      noticia(
        'Ciberataque ao Credibom expõe dados de clientes',
        'https://eco.sapo.pt/2025/08/01/um-incidente/',
      ),
    ),
    agora,
  )

test('RSS com CDATA, atribuição, orientação e vários filtros de exclusão', () => {
  const r = analisar(
    canais[1],
    xml(
      [
        noticia(),
        noticia(titulo, 'https://www.rtp.pt.exemplo.com/noticias/economia/noticia'),
        noticia(titulo, link, 'Não há provas de acesso não autorizado a dados pessoais.'),
        noticia('Ataque informático na empresa estrangeira expõe dados de clientes'),
        noticia('Fidelidade alvo de ciberataque?'),
        noticia(
          'Credibom sob ataque',
          'https://www.rtp.pt/noticias/economia/qualquer',
          'Indisponibilidade de serviços.',
        ),
        noticia(undefined, undefined, undefined, '2024-01-05'),
        noticia(undefined, undefined, undefined, '2025-09-01'),
        noticia('Falha de segurança no Credibom expõe dados de clientes', 'javascript:invalido'),
      ].join(''),
    ),
    agora,
  )
  assert.equal(r.lidas, 9)
  assert.equal(r.selecionadas.length, 1)
  const f = r.selecionadas[0]
  assert.equal(f.entidade, 'Credibom')
  assert.ok(f.empresa.includes('prestador') && f.utilizador.includes('banco'))
  assert.deepEqual(f.fontes, [link])
  assert.equal(f.certeza, 'Alcance em análise')
  assert.doesNotMatch(JSON.stringify(f), /<p>|CDATA|A empresa confirmou/)
  assert.throws(() => analisar(canais[0], '<!DOCTYPE rss>' + xml(''), agora))
  assert.throws(() => analisar(canais[0], '<html/>', agora))
})

test('apenas os metadados de incidentes verificados em domínios pt entram no registo', () => {
  const item = {
    Name: 'Teste',
    Title: 'Teste',
    Domain: 'teste.pt',
    DataClasses: ['Email addresses', 'Names'],
    BreachDate: '2024-01-01',
    AddedDate: '2025-08-02T10:00:00Z',
    IsVerified: true,
    IsSensitive: false,
    IsFabricated: false,
    IsStealerLog: false,
    IsSpamList: false,
    IsMalware: false,
    Description: 'texto de terceiros',
  }
  const l = analisar(
    canais[6],
    JSON.stringify([
      item,
      { ...item, IsVerified: false },
      { ...item, IsSensitive: true },
      { ...item, Domain: 'teste.pt.com' },
      { ...item, IsFabricated: true },
      { ...item, IsMalware: true },
    ]),
    agora,
  )
  assert.equal(l.selecionadas.length, 1)
  assert.deepEqual(l.selecionadas[0].dados, ['Email', 'Nome'])
  assert.doesNotMatch(JSON.stringify(l), /texto de terceiros/)
})

test('duas fontes publicam uma ficha que o editor pode validar, corrigir e retirar em definitivo', () => {
  const db = abrir(':memory:')
  try {
    assert.equal(relatorios(db).length, 0)
    const r = integrar(db, [rtp(), eco()], 'diária')
    assert.equal(r.historicas, arquivo.length)
    assert.equal(r.publicadas, arquivo.length + 1)
    assert.equal(r.repetidas, 1)
    const caso = () => publicadas(db).find((v) => v.fontes.includes(link) || v.entidade === 'Nome revisto')!
    const f = caso()
    assert.equal(f.automatica, true)
    assert.equal(f.fontes.length, 2)
    assert.equal(obter(db, f.id)?.estado, 'Por validar')
    assert.throws(() => alterar(db, f.id, 1, 'editor', { acao: 'validar' }))
    alterar(db, f.id, 1, 'editor', { acao: 'validar', conferido: true })
    assert.equal(caso().automatica, undefined)
    assert.equal(caso().publicada, f.publicada)
    const editada = {
      ...obter(db, f.id)!.trabalho,
      entidade: 'Nome revisto',
      titulo: 'Título revisto',
      fontes: ['https://example.org/correcao'],
    }
    alterar(db, f.id, 2, 'editor', { acao: 'guardar', ficha: editada })
    assert.notEqual(caso().titulo, editada.titulo)
    assert.throws(() => alterar(db, f.id, 3, 'editor', { acao: 'corrigir', ficha: editada }))
    alterar(db, f.id, 3, 'editor', { acao: 'corrigir', ficha: editada, conferido: true })
    assert.equal(integrar(db, [rtp(), eco()], 'manual').publicadas, 0)
    assert.equal(caso().titulo, editada.titulo)
    alterar(db, f.id, 4, 'editor', { acao: 'retirar', motivo: 'Correção necessária' })
    assert.equal(integrar(db, [rtp(), eco()], 'diária').publicadas, 0)
    assert.equal(caso(), undefined)
    assert.equal(publicadas(db).length, arquivo.length)
    assert.equal(painel(db).length, arquivo.length + 1)
    assert.equal(historico(db, f.id).length, 5)
    assert.equal(relatorios(db).length, 3)
  } finally {
    db.close()
  }
})

test('as fichas de arranque intactas são públicas, os rascunhos humanos e as alterações nunca o são', () => {
  const db = abrir(':memory:')
  try {
    const ids = amostra.map((f) => criar(db, f, 'importação'))
    const rascunho = criar(db, rtp().selecionadas[0], 'editor')
    alterar(db, ids[0], 1, 'editor', {
      acao: 'guardar',
      ficha: { ...amostra[0], titulo: 'Ainda em preparação' },
    })
    const r = integrar(db, [rtp()], 'diária')
    assert.equal(r.iniciais, 5)
    assert.equal(r.publicadas, 5 + arquivo.length)
    assert.equal(obter(db, rascunho)?.estado, 'Rascunho')
    assert.equal(obter(db, ids[0])?.estado, 'Rascunho')
    assert.equal(integrar(db, [rtp()], 'manual').publicadas, 0)
    assert.equal(publicadas(db).length, 5 + arquivo.length)
  } finally {
    db.close()
  }
})
