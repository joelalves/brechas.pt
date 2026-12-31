import assert from 'node:assert/strict'
import { test } from 'node:test'
import { esquemaGrok, validarGrok } from '../src/server/grok-pistas.ts'
import { idPublica } from '../src/server/pistas.ts'

const agora = Date.parse('2026-03-20T13:00:00Z')
const fonte = 'https://x.com/i/status/1234567890123456789'
const artigo = 'https://eco.sapo.pt/2026/03/20/possivel-incidente-em-portugal/'
const pista = {
  country: 'PT',
  title: ' Possível   incidente em Portugal ',
  publication_date: '2026-03-20',
  sources: [{ url: 'https://twitter.com/conta/status/1234567890123456789' }],
  requires_editorial_validation: true,
}
const lote = { source: 'grok', status: 'success', total_leads: 1, leads: [pista] }
const rejeitar = (valor: unknown) =>
  assert.throws(() => validarGrok(valor, agora), { message: 'Lote de pistas inválido.' })

test('Grok anuncia os campos obrigatórios e simula por omissão', () => {
  const esquema = JSON.parse(JSON.stringify(esquemaGrok))
  assert.equal(esquema.type, 'object')
  assert.equal(esquema.additionalProperties, false)
  assert.equal(esquema.properties.dry_run.default, true)
  assert.equal(esquema.properties.leads.maxItems, 5)
  assert.deepEqual(esquema.required, ['source', 'status', 'total_leads', 'leads'])
  assert.deepEqual(esquema.properties.leads.items.required, [
    'country',
    'title',
    'publication_date',
    'sources',
    'requires_editorial_validation',
  ])
  assert.deepEqual(validarGrok(lote, agora), {
    simular: true,
    total: 1,
    pistas: [
      {
        id: idPublica(fonte),
        fonte,
        data: pista.publication_date,
        titulo: 'Grok · Por verificar · Possível incidente em Portugal',
      },
    ],
  })
})

test('Grok elimina duplicados e só conserva os quatro campos privados da primeira referência', () => {
  const resultado = validarGrok(
    {
      ...lote,
      dry_run: false,
      execution_id: 'ronda-1',
      total_leads: 3,
      status: 'partial',
      search_from: '2026-03-20T07:00:00Z',
      search_until: null,
      coverage: { sources_consulted: ['Imprensa'], limitations: [], sources_unavailable: [] },
      leads: [
        {
          ...pista,
          summary: 'Não guardar',
          organisation: null,
          discovery_type: 'NEW_INCIDENT',
          regulatory_fine: {
            amount: null,
            currency: null,
            authority: null,
            decision_date: null,
            status: null,
          },
          affected_data: [],
          new_information: [],
          sources: [...pista.sources, { url: artigo, name: null }],
        },
        { ...pista, title: 'Título diferente', sources: [{ url: fonte }] },
        { ...pista, sources: [{ url: artigo }] },
      ],
    },
    agora,
  )
  assert.equal(resultado.simular, false)
  assert.equal(resultado.total, 3)
  assert.deepEqual(resultado.pistas, [
    ...validarGrok(lote, agora).pistas,
    { ...validarGrok(lote, agora).pistas[0], id: idPublica(artigo), fonte: artigo },
  ])
})

test('Grok exige contagens e estados coerentes, com limite antes da deduplicação', () => {
  const vazio = { ...lote, total_leads: 0, leads: [] }
  for (const status of ['partial', 'no_results', 'error'])
    assert.deepEqual(validarGrok({ ...vazio, status }, agora), { simular: true, total: 0, pistas: [] })
  for (const status of ['error', 'no_results', 'desconhecido']) rejeitar({ ...lote, status })
  for (const erro of [
    null,
    [],
    vazio,
    { ...lote, dry_run: 'false' },
    { ...lote, total_leads: 0 },
    { ...lote, source: 'outra' },
    { ...lote, publish: true },
    { ...lote, total_leads: 6, leads: Array(6).fill(pista) },
  ])
    rejeitar(erro)
  assert.equal(validarGrok({ ...lote, total_leads: 5, leads: Array(5).fill(pista) }, agora).total, 5)
})

test('Grok usa a mesma chave das notícias portuguesas do arquivo e a data local de Lisboa', () => {
  const instante = Date.parse('2026-07-28T23:15:00Z')
  const url =
    'https://observador.pt/2026/07/29/universidade-de-aveiro-sofreu-ataque-informatico-contas-de-e-mail-violadas-e-dados-pessoais-expostos/'
  const noticia = {
    ...pista,
    title: 'Incidente na Universidade de Aveiro',
    summary: 'A'.repeat(400),
    discovery_type: 'INCIDENT_UPDATE',
    evidence_classification: 'JOURNALISTIC_REPORT',
    publication_date: '2026-07-29',
    sources: [{ url, name: 'Observador' }],
  }
  const resultado = validarGrok(
    { ...lote, search_from: '2026-07-29', search_until: '2026-07-28T23:10:00Z', leads: [noticia] },
    instante,
  )
  assert.equal(resultado.pistas[0].fonte, url)
  assert.equal(resultado.pistas[0].id, idPublica(url))
})

test('Grok rejeita o lote inteiro por dados pessoais, datas ou campos inválidos', () => {
  for (const campos of [
    { country: 'ES' },
    { title: '    ' },
    { title: null },
    { title: 'X'.repeat(151) },
    { summary: 'X'.repeat(401) },
    { discovery_type: 'OTHER' },
    { evidence_classification: 'AUTOMATICALLY_CONFIRMED' },
    { requires_editorial_validation: false },
    { sources: [] },
    { id: 'pt-imposto' },
    { publication_date: '2026-02-29' },
    { publication_date: '2026-03-21' },
    { publication_date: '2026-02-17' },
    { publication_date: null },
    { incident_date: '2026-03-21' },
    { title: 'Correio nome@example.org' },
    { title: 'Telefone 912 345 678' },
    { title: 'NIF 123.456.789' },
    { title: 'Texto\u202eoculto' },
    { title: '<script>texto</script>' },
    { title: 'Ver https://example.org/' },
    { sources: [{ url: artigo, publication_date: '2026-03-21' }] },
  ])
    rejeitar({ ...lote, total_leads: 2, leads: [pista, { ...pista, ...campos }] })
  rejeitar({ ...lote, search_from: '2026-03-19', search_until: '2026-03-18' })
  rejeitar({ ...lote, search_until: '2026-03-20T13:00:01Z' })
})

test('Grok valida todas as referências e recusa outros destinos ou ligações ambíguas', () => {
  for (const url of [
    'http://x.com/i/status/123',
    'https://x.com/conta',
    'https://twitter.com/a/status/0123',
    'https://x.com/i/status/123?utm_source=x',
    'https://x.com/i/status/123#fragmento',
    'https://x.com.evil.example/a/status/123',
    'https://eco.sapo.pt@localhost/noticia-qualquer',
    'https://conta:senha@eco.sapo.pt/noticia-qualquer',
    'https://127.0.0.1/noticia-qualquer',
    'https://example.org/noticia-qualquer',
    'https://eco.sapo.pt:443/noticia-qualquer',
    'https://eco.sapo.pt/api/noticia-qualquer',
    'https://eco.sapo.pt/redirect/noticia-qualquer',
    'https://eco.sapo.pt/topico/ciberseguranca/feed/',
    'https://www.cnpd.pt/comunicacao-publica/noticias/',
    artigo + 'ficheiro.zip',
    artigo + '../outra-pagina',
    artigo + '%2f',
    artigo + '?id=1',
    artigo + '#x',
  ])
    rejeitar({ ...lote, leads: [{ ...pista, sources: [...pista.sources, { url }] }] })
})
