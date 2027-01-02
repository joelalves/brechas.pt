import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { abrir, transacao } from '../src/server/db.ts'
import { criar, obter, alterar, historico, publicadas } from '../src/server/editorial.ts'
import {
  alvosRascunhos,
  lerReferencias,
  pesquisarRascunhos,
  lacunas,
} from '../src/server/pesquisa-rascunhos.ts'
import { aplicarRascunhos, estudos, ultimoEstudo } from '../src/server/rascunhos.ts'
import { completarRascunhos, preparar } from '../src/server/ronda.ts'
import { integrar } from '../src/server/recolha.ts'
import { fontesAtivas, urlIndice } from '../src/server/observacao.ts'
import { hoje, validar, type Ficha } from '../src/data/registro.ts'
import { guardarPistas, idPublica, paginaPistas } from '../src/server/pistas.ts'

const dia = hoje()
const site = 'https://threat.pt/pt/ciberataques/exemplo-portugal-2026-12'
const aviso = 'https://www.cnpd.pt/comunicacao-publica/noticias/exemplo-incidente/'
const referencia = 'https://www.ciberseguranca.pt/nota-da-empresa-exemplo/'
const titulo = 'Comunicação privada a rever'
const ficha: Ficha = {
  entidade: 'Exemplo Portugal',
  titulo,
  data: dia,
  emInvestigacao: 'sim',
  risco: 'Por avaliar',
  setor: 'Por determinar',
  certeza: 'Exposição por confirmar',
  fontes: [site, referencia],
  factos: 'Uma empresa comunicou um possível incidente num fornecedor.',
  impacto: 'A verificar.',
  dados: [],
  agora: '',
  utilizador: '',
  empresa: '',
  canal: '',
}
const nota = [
  referencia,
  'relato',
  'Retalho',
  'Email, Encomendas',
  'A imprensa refere que o possível acesso abrange o correio eletrónico e encomendas.',
  'Pedir ao fornecedor o número de clientes afetados.',
].join('|')
const indice = urlIndice(fontesAtivas().find((f) => f.id === 'F23')!)
function iniciar(t: TestContext, autor = 'investigação automática', inicial = ficha) {
  const db = abrir(':memory:')
  t.after(() => db.close())
  const id = criar(db, inicial, autor)
  const pedidos: string[] = []
  const respostas = new Map<string, string>()
  t.mock.method(globalThis, 'fetch', async (u: string, o: RequestInit) => {
    pedidos.push(u)
    assert.equal(o.redirect, 'manual')
    return new Response(respostas.get(u) ?? '<rss><channel></channel></rss>')
  })
  return { db, id, pedidos, respostas }
}
function oficial(respostas: Map<string, string>) {
  respostas.set(indice, '<a href="' + aviso + '">Comunicado Exemplo Portugal</a>')
  respostas.set(
    aviso,
    '<article><h1>Exemplo confirma fuga de dados pessoais</h1><time datetime="' +
      dia +
      '"></time><p>A empresa portuguesa Exemplo confirmou uma fuga de dados pessoais em Portugal. Os dados expostos incluem email e telefone.</p></article>',
  )
}
test('A investigação privada completa a ficha, preserva a fila, valida o envio para revisão e é idempotente', async (t) => {
  const { db, id, pedidos } = iniciar(t)
  guardarPistas(db, [
    {
      id: 'F67',
      nome: 'RSS',
      lidas: 1,
      selecionadas: [],
      falhou: false,
      pistas: [{ id: idPublica(site), fonte: site, titulo: 'THREAT.PT · Exemplo Portugal', data: dia }],
    },
  ])
  assert.throws(() => validar(ficha), /tipos de dados.*prevenção.*ações imediatas/)
  const r = await completarRascunhos(db, nota)
  assert.equal(r.completos, 1)
  assert.equal(r.alterados, 1)
  assert.equal(paginaPistas(db, null).pagina.total, 1)
  const novo = obter(db, id)!
  assert.equal(novo.versao, 2)
  assert.equal(novo.estado, 'Rascunho')
  assert.equal(novo.publicada, null)
  assert.equal(novo.trabalho.titulo, titulo)
  assert.deepEqual(novo.trabalho.dados, ['Email', 'Encomendas'])
  assert.match(novo.trabalho.agora, /encomenda/)
  assert.equal(novo.trabalho.risco, 'Médio')
  validar(novo.trabalho)
  assert.equal((await completarRascunhos(db, nota)).alterados, 0)
  assert.equal((await completarRascunhos(db)).alterados, 0)
  assert.equal(ultimoEstudo(db)?.completos, 1)
  assert.equal(historico(db, id).length, 2)
  assert.deepEqual(obter(db, id), novo)
  assert.equal(publicadas(db).length, 0)
  assert.ok(!pedidos.some((url) => url.includes('exemplo') || url.includes('fornecedor')))
  assert.ok(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='recolhas'").get())
  assert.equal(estudos(db, [id]).get(id)?.editorial, referencia)
  alterar(db, id, 2, 'editor', { acao: 'rever' })
  assert.equal(alvosRascunhos(db).length, 0)
  await assert.rejects(completarRascunhos(db), /Não há rascunhos/)
})
test('Na ronda agendada o agente volta a pesquisar o rascunho sem pistas pendentes e reserva as provas', async (t) => {
  const { db, id, respostas, pedidos } = iniciar(t)
  integrar(db, [], 'manual')
  const n = publicadas(db).length
  oficial(respostas)
  const plano = await preparar(db, 'hora-exemplo', '2027-01-02T13')
  assert.equal(pedidos.filter((u) => u === aviso).length, 1)
  assert.ok(plano.estudos?.some((p) => p.alvo.id === id && p.provas.some((v) => v.url === aviso)))
  const rel = integrar(db, plano.resultados, 'horária', false, plano)
  assert.equal(rel.rascunhosPrivados?.alterados, 1)
  assert.equal(rel.publicadas, 0)
  assert.equal(publicadas(db).length, n)
  const atual = obter(db, id)!
  assert.equal(atual.estado, 'Rascunho')
  assert.ok(atual.trabalho.fontes.includes(aviso))
  assert.ok(atual.trabalho.dados.includes('Email'))
  assert.ok(atual.trabalho.dados.includes('Telefone'))
  assert.equal(atual.trabalho.emInvestigacao, 'sim')
  assert.ok(!JSON.stringify(rel).includes(titulo))
})
test('Uma edição simultânea invalida o plano. O agente respeita o texto humano e as remoções posteriores', async (t) => {
  const { db, id } = iniciar(t)
  const plano = pesquisarRascunhos(alvosRascunhos(db)).concluir([])
  alterar(db, id, 1, 'editor', {
    acao: 'guardar',
    ficha: { ...ficha, empresa: 'Recomendação humana.', setor: 'Comércio', risco: 'Baixo' },
  })
  const r = transacao(db, () => aplicarRascunhos(db, plano, []))
  assert.equal(r.conflitos, 1)
  assert.equal(r.alterados, 0)
  await completarRascunhos(db, nota)
  const f = obter(db, id)!
  assert.equal(f.trabalho.empresa, 'Recomendação humana.')
  assert.equal(f.trabalho.setor, 'Comércio')
  assert.equal(f.trabalho.risco, 'Baixo')
  assert.equal(f.trabalho.impacto, ficha.impacto)
  alterar(db, id, f.versao, 'editor', { acao: 'guardar', ficha: { ...f.trabalho, dados: [], agora: '' } })
  await completarRascunhos(db, nota)
  assert.deepEqual(obter(db, id)!.trabalho.dados, [])
  assert.equal(obter(db, id)!.trabalho.agora, '')
  assert.ok(lacunas(obter(db, id)!.trabalho).includes('ações imediatas'))
})
test('Alegações têm risco em aberto, preservam a incerteza e não são confirmação independente', async (t) => {
  const { db, id } = iniciar(t, 'editor', { ...ficha, setor: '', risco: '', fontes: [site] })
  const texto = [
    site,
    'alegacao',
    'Retalho',
    'Encomendas (alegação)',
    'A existência dos registos não está comprovada.',
    'Obter uma resposta da empresa.',
  ].join('|')
  await completarRascunhos(db, texto)
  const f = obter(db, id)!.trabalho
  assert.equal(f.certeza, 'Exposição por confirmar')
  assert.equal(f.risco, 'Por avaliar')
  assert.equal(f.factos, ficha.factos)
  assert.equal(f.impacto, ficha.impacto)
  validar(f)
  assert.equal((await completarRascunhos(db)).alterados, 0)
  assert.equal(publicadas(db).length, 0)
  const alvos = alvosRascunhos(db)
  for (const s of [
    texto.replace('alegacao', 'documento'),
    texto.replace(site, aviso),
    texto + '||2026-12-01',
    texto + '||||https://invalida.pt/falso-documento',
    texto + '\n' + texto,
  ])
    assert.throws(() => lerReferencias(s, alvos))
})
test('Não tocar em versões com publicação anterior, versões visíveis, amostras e fontes ambíguas', async (t) => {
  const { db, id } = iniciar(t)
  const outra = criar(db, { ...ficha, titulo: 'Outra versão' }, 'editor')
  assert.throws(() => lerReferencias(nota, alvosRascunhos(db)))
  db.prepare('UPDATE fichas SET visivel=trabalho WHERE id=?').run(id)
  db.prepare('UPDATE fichas SET publicada=? WHERE id=?').run(new Date().toISOString(), outra)
  criar(db, { ...ficha, entidade: 'Amostra' }, 'importação')
  assert.equal(alvosRascunhos(db).length, 0)
  await assert.rejects(completarRascunhos(db))
  assert.equal(obter(db, id)!.versao, 1)
})

test('Identifica automaticamente setor e tipos nos factos, sem presumir dados excluídos, medidas ou datas', async (t) => {
  const { db, id } = iniciar(t)
  const texto = [
    referencia,
    'relato',
    '',
    '',
    'A seguradora de viagens indica que os relatórios podem incluir nomes, email e número de passaporte. O aviso exclui contas de pagamento e contactos. Desconhece-se se houve acesso a itinerários.',
    'Confirmar o alcance por cliente e o aviso original.',
    dia,
    '',
    dia,
  ].join('|')
  const res = await completarRascunhos(db, texto)
  const f = obter(db, id)!.trabalho
  assert.equal(res.completos, 1)
  assert.equal(f.setor, 'Seguros')
  assert.deepEqual(f.dados, ['Nome (possível)', 'Email (possível)', 'Documento de identificação (possível)'])
  assert.equal(f.risco, 'Alto')
  assert.equal(f.detecao, dia)
  assert.equal(f.incidente, undefined)
  assert.equal(f.certeza, 'Exposição por confirmar')
  assert.equal((await completarRascunhos(db)).alterados, 0)
})
test('Uma negativa vence o contributo manual e evita introduzir a exposição ou a data contestada', (t) => {
  const { db, id } = iniciar(t)
  const alvos = alvosRascunhos(db)
  const pesquisa = pesquisarRascunhos(alvos)
  pesquisa.artigo({
    url: aviso,
    canal: 'F23',
    nome: 'CNPD',
    tipo: 'Oficial',
    titulo: 'Exemplo Portugal nega fuga de dados',
    corpo: 'Não houve acesso indevido.',
    data: dia,
  })
  const notas = lerReferencias(nota + '||' + dia, alvos)
  const r = transacao(db, () => aplicarRascunhos(db, pesquisa.concluir([]), [], notas))
  assert.equal(r.completos, 0)
  assert.ok(estudos(db, [id]).get(id)?.conflito)
  assert.equal(obter(db, id)?.trabalho.incidente, undefined)
  assert.deepEqual(obter(db, id)?.trabalho.dados, [])
  assert.equal(obter(db, id)?.trabalho.factos, ficha.factos)
})
test('Uma pista alegada apenas identifica a categoria mencionada, sem adivinhar nomes ou contactos', async (t) => {
  const { db, id } = iniciar(t)
  const texto = [
    site,
    'alegacao',
    '',
    '',
    'A alegação relativa à cadeia de restauração refere 400 registos de encomendas. Desconhece-se se os dados incluem email ou nomes.',
    'Faltam a confirmação da empresa e os campos de cada registo.',
  ].join('|')
  const r = await completarRascunhos(db, texto)
  const f = obter(db, id)!.trabalho
  assert.equal(r.completos, 1)
  assert.deepEqual(f.dados, ['Registos de encomendas (alegação)'])
  assert.equal(f.setor, 'Restauração')
  assert.equal(f.risco, 'Por avaliar')
  assert.equal(f.emInvestigacao, 'sim')
  assert.equal(publicadas(db).length, 0)
})
