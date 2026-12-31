import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { hoje } from '../src/data/registro.ts'
import { arquivo } from '../src/server/arquivo.ts'
import { abrir } from '../src/server/db.ts'
import { alterar, obter } from '../src/server/editorial.ts'
import { LogPedido } from '../src/server/logs.ts'
import { cruzar, prova } from '../src/server/provas.ts'
import { alteracoesConfirmadas, integrar, relatorios } from '../src/server/recolha.ts'

const noticia = {
  ...arquivo[0],
  entidade: 'Credibom',
  setor: 'Finanças',
  data: '2025-01-15',
  titulo: 'Credibom e dados de clientes',
  factos: 'Texto reservado',
  dados: ['Nome'],
  certeza: 'Alcance em análise',
  fontes: ['https://www.rtp.pt/noticias/economia/episodio-reservado_n12345'],
}
const canal = { id: 'F02', nome: 'RTP', lidas: 1, selecionadas: [noticia], falhou: false }
const ia = {
  modelo: 'openai/gpt-5.4-nano',
  pedidos: 1,
  analisados: 1,
  falhas: 0,
  pendentes: 0,
  estado: 'concluida',
}

function preparar(t: TestContext) {
  const db = abrir(':memory:')
  t.after(() => db.close())
  integrar(db, [], 'manual')
  const saida: string[] = []
  for (const metodo of ['log', 'warn', 'error'] as const)
    t.mock.method(console, metodo, (s: string) => saida.push(s))
  const linhas = (log: LogPedido) => saida.map((s) => JSON.parse(s)).filter((l) => l.pedido === log.id)
  const iniciar = () => {
    const log = new LogPedido('/api/recolher', 'POST')
    log.iniciarRecolha('horaria')
    return log
  }
  return { db, saida, linhas, iniciar }
}

test('só regista o que foi confirmado, sem texto privado nem campos extra do modelo', (t) => {
  const { db, saida, linhas, iniciar } = preparar(t)
  const log = iniciar()
  log.contarFontes([canal])
  const ronda = {
    id: log.id,
    inicio: new Date().toISOString(),
    revisoes: [],
    leituras: [],
    resultados: [canal],
    ia: { ...ia, resposta: 'Texto reservado' },
  }
  const r = integrar(db, ronda.resultados, 'horária', false, ronda)
  const [alteracao] = alteracoesConfirmadas(r)
  assert.equal(alteracao.versao, 1)
  assert.deepEqual(alteracoesConfirmadas(relatorios(db)[0]), [])
  assert.doesNotMatch(JSON.stringify(r), /Credibom|reservado/)
  log.integracao(r)
  assert.deepEqual(
    linhas(log).map((l) => l.evento),
    ['recolha.inicio'],
  )
  log.concluir(200)
  log.concluir(200)
  const eventos = linhas(log)
  assert.deepEqual(
    eventos.map((l) => l.evento),
    ['recolha.inicio', 'recolha.noticia', 'recolha'],
  )
  const [, n, fim] = eventos
  assert.equal(n.id, alteracao.id)
  assert.equal(n.entidade, 'Credibom')
  assert.equal(n.acao, 'criada')
  assert.equal(n.estado_novo, 'Por validar')
  assert.deepEqual(n.valores.dados, ['Nome'])
  assert.deepEqual(n.dominios, ['www.rtp.pt'])
  assert.deepEqual(n.fontes, ['F02'])
  assert.equal(fim.criou_noticias, true)
  assert.equal(fim.alterou_noticias, false)
  assert.deepEqual(fim.ia, ia)
  const repetida = iniciar()
  repetida.contarFontes([canal])
  repetida.integracao(integrar(db, [canal], 'horária'))
  repetida.concluir(200)
  const resumo = linhas(repetida).at(-1)
  assert.equal(resumo.repetidas, 1)
  assert.equal(resumo.criou_noticias, false)
  assert.equal(resumo.alterou_noticias, false)
  assert.equal(resumo.motivo, 'repetidas')
  assert.equal(resumo.ignoradas, 1)
  assert.match(resumo.mensagem, /referências repetidas/)
  assert.doesNotMatch(saida.join(' '), /reservado|n12345|https:/)
})

test('uma revisão mostra campos e dados novos, um conflito só conta como pendente', (t) => {
  const { db, linhas, iniciar, saida } = preparar(t)
  const [{ id }] = alteracoesConfirmadas(integrar(db, [canal], 'manual'))
  alterar(db, id, 1, 'editor', { acao: 'validar', conferido: true })
  const registo = obter(db, id)!
  const p = prova(
    {
      canal: 'F23',
      nome: 'CNPD',
      tipo: 'Oficial',
      titulo: 'Credibom confirma fuga de dados pessoais',
      corpo:
        'O Credibom confirmou uma fuga de dados pessoais de clientes de 15 de janeiro de 2025. Os dados expostos incluem nome, email e telefone.',
      url: 'https://www.cnpd.pt/comunicacao-publica/noticias/decisao-credibom/',
      data: hoje(),
    },
    [registo],
    hoje(),
  )
  assert.ok(p)
  const resultados = [{ id: 'F23', nome: 'CNPD', lidas: 1, selecionadas: [], falhou: false }]
  const revisoes = cruzar([p], [registo], resultados)
  const gravar = () => {
    const log = iniciar()
    log.contarFontes(resultados)
    log.integracao(
      integrar(db, resultados, 'horária', false, {
        id: log.id,
        inicio: new Date().toISOString(),
        resultados,
        revisoes,
        leituras: [],
      }),
    )
    log.concluir(200)
    return linhas(log)
  }
  const [, n, resumo] = gravar()
  assert.equal(n.acao, 'atualizada')
  assert.equal(n.versao, 3)
  assert.equal(n.estado_anterior, 'Publicada')
  assert.equal(n.estado_novo, 'Por validar')
  assert.deepEqual(n.fontes, ['F23'])
  assert.deepEqual(n.dominios, ['www.cnpd.pt'])
  assert.deepEqual(n.valores.dados, ['Email', 'Telefone'])
  assert.ok(n.campos.includes('factos') && n.campos.includes('dados') && !n.campos.includes('entidade'))
  assert.equal(resumo.alterou_noticias, true)
  const conflito = gravar()
  assert.ok(!conflito.some((l) => l.evento === 'recolha.noticia'))
  assert.equal(conflito.at(-1).pendentes, 1)
  assert.equal(conflito.at(-1).estado, 'parcial')
  assert.doesNotMatch(saida.join(' '), /reservado|decisao-credibom|O Credibom confirmou/)
})

test('a falha de persistência não anuncia publicações e as rondas ignoradas têm motivo', (t) => {
  const { db, linhas, iniciar } = preparar(t)
  const log = iniciar()
  log.contarFontes([canal])
  log.integracao(integrar(db, [canal], 'manual'))
  log.fase('escrita')
  log.concluir(503)
  assert.deepEqual(
    linhas(log).map((l) => l.evento),
    ['recolha.inicio', 'recolha'],
  )
  const fim = linhas(log).at(-1)
  assert.equal(fim.gravacao, 'nao_confirmada')
  assert.ok(!('publicadas' in fim))
  assert.equal(fim.estado, 'erro')
  assert.equal(fim.motivo, 'erro_gravacao')
  assert.ok(!('decisoes' in fim))
  const pausa = new LogPedido('/api/recolher', 'POST')
  pausa.ignorarRecolha('pausa')
  pausa.concluir(200)
  assert.equal(linhas(pausa)[0].estado, 'pausa')
  assert.equal(linhas(pausa)[0].criou_noticias, false)
  assert.equal(linhas(pausa)[0].gravacao, 'nao_aplicavel')
})

test('a releitura na transação rejeita uma versão incoerente e reverte a escrita', (t) => {
  const { db } = preparar(t)
  db.exec(
    'CREATE TRIGGER incoerente AFTER INSERT ON fichas BEGIN UPDATE fichas SET visivel=NULL WHERE id=NEW.id; END',
  )
  assert.throws(() => integrar(db, [canal], 'manual'), /versão pública/)
  assert.equal(relatorios(db).length, 1)
  db.exec('DROP TRIGGER incoerente')
  assert.equal(integrar(db, [canal], 'manual').publicadas, 1)
})

test('uma coima só divulga o estado, a quantia e o domínio. Dados pessoais ficam de fora', (t) => {
  const { db, linhas, iniciar, saida } = preparar(t)
  const log = iniciar()
  const f = {
    ...noticia,
    titulo: 'Aviso para privado@example.invalid',
    dados: ['Nome', 'Contacto 999 999 999'],
    sancao: {
      estado: 'aplicada' as const,
      ambito: 'PT' as const,
      valor: '1234,56',
      data: '2025-02-01',
      autoridade: 'CNPD',
      processo: 'processo-privado',
      nota: 'Texto reservado',
      fonte: 'https://www.cnpd.pt/comunicacao-publica/noticias/decisao-privada/',
      acompanhamento: '',
    },
  }
  const resultados = [{ ...canal, selecionadas: [f] }]
  log.contarFontes(resultados)
  log.integracao(integrar(db, resultados, 'horária'))
  log.concluir(200)
  const [, n] = linhas(log)
  assert.equal(n.valores.coima_eur, 1234.56)
  assert.equal(n.valores.coima_estado, 'aplicada')
  assert.deepEqual(n.valores.dados, ['Nome'])
  assert.deepEqual(n.dominios, ['www.rtp.pt', 'www.cnpd.pt'])
  assert.doesNotMatch(saida.join(' '), /privad|reservado|999 999 999|example\.invalid/)
})

test('nenhuma fonte respondeu é distinto de uma recolha concluída sem alterações', (t) => {
  const { db, linhas, iniciar } = preparar(t)
  const log = iniciar()
  const resultados = [{ ...canal, lidas: 0, selecionadas: [], falhou: true }]
  log.contarFontes(resultados)
  log.integracao(integrar(db, resultados, 'horária'))
  log.fase('fontes')
  log.concluir(503)
  const fim = linhas(log).at(-1)
  assert.equal(fim.estado, 'falha_fontes')
  assert.equal(fim.motivo, 'falha_fontes')
  assert.equal(fim.gravacao, 'confirmada')
  assert.equal(fim.nivel, 'error')
  assert.match(fim.mensagem, /Nenhuma fonte/)
})

test('distingue ausência de novidades, cobertura parcial e pistas, sem duplicar o resumo manual', (t) => {
  const { db, linhas } = preparar(t)
  const vazio = { ...canal, selecionadas: [], lidas: 0 }
  for (const motivo of ['sem_novidades', 'cobertura_parcial', 'novas_pistas', 'pendentes']) {
    const log = new LogPedido('/admin', 'POST')
    log.iniciarRecolha('manual')
    const canais = motivo === 'cobertura_parcial' ? [vazio, { ...vazio, id: 'F23', falhou: true }] : [vazio]
    log.contarFontes(canais)
    const r = integrar(db, canais, 'manual')
    if (motivo === 'novas_pistas') r.pistas = 1
    if (motivo === 'pendentes') r.pendentes = 1
    log.integracao(r)
    log.concluir(200)
    log.concluir(200)
    const finais = linhas(log).filter((l) => l.evento === 'recolha')
    assert.equal(finais.length, 1)
    assert.equal(finais[0].motivo, motivo)
    assert.equal(finais[0].iniciativa, 'manual')
    assert.equal(finais[0].decisoes.criadas, 0)
    assert.equal(finais[0].decisoes.atualizadas, 0)
    assert.ok(finais[0].duracao_ms >= 0)
  }
})
