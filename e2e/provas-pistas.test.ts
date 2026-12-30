import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hoje } from '../src/data/registro.ts'
import { arquivo } from '../src/server/arquivo.ts'
import type { Registo } from '../src/server/editorial.ts'
import type { Resultado } from '../src/server/fontes.ts'
import { cruzar, prova, type Artigo } from '../src/server/provas.ts'

const dia = hoje()
const antes = (dias: number) => new Date(Date.parse(dia) - dias * 86400000).toISOString().slice(0, 10)
const registo: Registo = {
  id: 'teste',
  estado: 'Publicada',
  versao: 3,
  atualizada: dia + 'T09:00:00Z',
  publicada: antes(2) + 'T12:00:00Z',
  trabalho: {
    ...arquivo[0],
    entidade: 'Exemplo',
    titulo: 'Incidente de segurança na Exemplo',
    factos: 'Foram expostos dados pessoais de clientes.',
    resposta: '',
    data: antes(2),
    incidente: '',
    dados: ['Email'],
    certeza: 'Exposição confirmada',
    fontes: ['https://exemplo.pt/aviso/'],
  },
}
function noticia(n: number, corpo: string, extra: Partial<Artigo> = {}): Artigo {
  return {
    titulo: 'Exemplo esclarece incidente de segurança',
    nome: 'Jornal ' + n,
    tipo: 'Imprensa',
    url: 'https://jornal' + n + '.pt/noticias/incidente/',
    data: dia,
    canal: 'F0' + n,
    corpo,
    primeiraLeitura: true,
    ...extra,
  }
}
function analisar(artigos: Artigo[], registos: Registo[] = [registo]) {
  const resultados: Resultado[] = artigos.map((a) => ({
    nome: a.nome,
    id: a.canal,
    selecionadas: [],
    falhou: false,
    lidas: 1,
  }))
  const analisadas = new Set<string>()
  const provas = artigos.map((a) => prova(a, registos, dia)).filter((p) => p !== undefined)
  const revisoes = cruzar(provas, registos, resultados, analisadas)
  return {
    revisoes,
    analisadas: [...analisadas],
    pistas: resultados.flatMap((r) => r.pistas?.map((p) => p.fonte) ?? []),
    novas: resultados.flatMap((r) => r.selecionadas),
  }
}

const seguimento = 'Na sequência do ciberataque, a Exemplo notificou a CNPD.'
test('a imprensa tem de corroborar cada medida do mesmo episódio recente', () => {
  const a = noticia(1, seguimento + ' A Exemplo apresentou queixa-crime.')
  const b = noticia(2, 'A Exemplo notificou a CNPD no seguimento do incidente de segurança.')
  assert.deepEqual(analisar([a]).pistas, [a.url])
  const par = analisar([a, b])
  assert.deepEqual(par.revisoes[0].medidas, ['O incidente foi comunicado à CNPD.'])
  assert.deepEqual(par.revisoes[0].dados, [])
  assert.equal(par.revisoes[0].confirmar, false)
  const republicacao = analisar([a, { ...b, corpo: a.corpo }])
  assert.equal(republicacao.revisoes.length, 0)
  assert.deepEqual(republicacao.pistas, [a.url, b.url])
  const agencia = analisar([a, b].map((p) => ({ ...p, corpo: p.corpo + ' Lusa.' })))
  assert.equal(agencia.revisoes.length, 0)
  assert.deepEqual(agencia.pistas, [a.url, b.url])
  const comunicado = analisar([a, b].map((p) => ({ ...p, corpo: 'Segundo o comunicado, ' + p.corpo })))
  assert.equal(comunicado.revisoes.length, 0)
  assert.deepEqual(comunicado.pistas, [a.url, b.url])
})

test('nome e data próxima não bastam, nem se associam episódios ambíguos ou dados privados', () => {
  const a = noticia(1, seguimento, { tipo: 'Oficial' })
  assert.equal(analisar([a]).revisoes.length, 1)
  for (const corpo of [
    'A Exemplo notificou a CNPD sobre o ciberataque.',
    seguimento + ' O ataque ocorreu em ' + antes(10) + '.',
    seguimento + ' Trata-se de outro episódio.',
    seguimento.replace('notificou', 'não notificou'),
  ])
    assert.equal(prova({ ...a, corpo }, [registo], dia), undefined)
  const antiga = { ...registo, id: 'antiga', trabalho: { ...registo.trabalho, data: antes(10) } }
  const outra = { ...registo, id: 'outra', trabalho: { ...registo.trabalho, entidade: 'Outra' } }
  assert.equal(prova(a, [antiga], dia), undefined)
  assert.equal(prova(a, [registo, antiga], dia), undefined)
  assert.equal(
    prova(
      { ...a, tipo: 'Imprensa', corpo: seguimento + ' A Outra também foi afetada.' },
      [registo, outra],
      dia,
    ),
    undefined,
  )
  assert.equal(prova(a, [{ ...registo, estado: 'Em revisão' }], dia), undefined)
})

test('recupera fontes de imprensa anteriores à validação só para um episódio inequívoco e corroborado', () => {
  const a = noticia(1, 'A Exemplo notificou a CNPD pelo ciberataque de ' + antes(2) + '.', { data: antes(1) })
  const b = noticia(2, 'Pelo incidente de segurança de ' + antes(2) + ', a Exemplo notificou a CNPD.', {
    data: antes(1),
  })
  assert.equal(analisar([a, b]).revisoes.length, 1)
  for (const extra of [
    { primeiraLeitura: false },
    { url: registo.trabalho.fontes[0] },
    { corpo: seguimento },
  ])
    assert.equal(analisar([a, { ...b, ...extra }]).revisoes.length, 0)
})

test('apenas os factos já publicados contam como redundantes, uma categoria isolada fica em espera', () => {
  const a = noticia(
    1,
    'A Exemplo confirmou a fuga de dados pessoais de ' + antes(2) + '. Os dados expostos incluem email.',
  )
  const b = noticia(2, a.corpo.replace('email.', 'email e telefone.'))
  assert.deepEqual(analisar([a]).analisadas, [a.url])
  const grupo = analisar([a, b])
  assert.deepEqual(grupo.analisadas, [a.url])
  assert.equal(grupo.revisoes.length, 0)
  assert.deepEqual(grupo.pistas, [b.url])
  assert.deepEqual(analisar([b]).analisadas, [])
  const parcial = { ...registo, trabalho: { ...registo.trabalho, certeza: 'Alcance em análise' } }
  const confirmacao = analisar([{ ...a, tipo: 'Oficial' }], [parcial])
  assert.deepEqual(confirmacao.analisadas, [])
  assert.equal(confirmacao.revisoes[0].confirmar, true)
})

test('novo caso de empresa portuguesa só entra com fontes independentes e nexo nacional', () => {
  const a = noticia(
    1,
    'A empresa portuguesa Exemplo confirmou uma fuga de dados pessoais. Os dados expostos incluem email.',
    { titulo: 'Exemplo confirma fuga de dados pessoais' },
  )
  const b = noticia(
    2,
    'A empresa portuguesa Exemplo comunicou uma fuga de dados pessoais. Foram expostos dados pessoais, incluindo email.',
    { titulo: a.titulo },
  )
  assert.equal(analisar([a], []).novas.length, 0)
  const grupo = analisar([a, b], [])
  assert.equal(grupo.novas.length, 1)
  assert.equal(grupo.novas[0].certeza, 'Alcance em análise')
  assert.deepEqual(grupo.novas[0].dados, ['Email'])
  assert.deepEqual(grupo.novas[0].fontes, [a.url, b.url])
  for (const extra of [
    { tipo: 'Pista' },
    { corpo: a.corpo.replace('portuguesa', 'estrangeira') },
    { corpo: a.corpo + ' O ataque não afetou Portugal.' },
  ])
    assert.equal(prova({ ...a, ...extra }, [], dia), undefined)
})
