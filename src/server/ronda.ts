import { associarPistas } from './associacoes-pistas.ts'
import { alvosRascunhos, lerReferencias } from './pesquisa-rascunhos.ts'
import { aplicarRascunhos } from './rascunhos.ts'
import { aplicarInvestigacao } from './investigacao.ts'
import { lerNotas } from './notas-investigacao.ts'
import { isDeepStrictEqual } from 'node:util'
import { comDecisao } from './decisoes.ts'
import { contexto, ErroEditorial, fecha, hoje, validar, type Ficha } from '../data/registro.ts'
import { transacao, type Base } from './db.ts'
import { obter, fichaComProcesso, type Registo } from './editorial.ts'
import { endereco, fontesAtivas, observar, type Leitura, type Espera } from './observacao.ts'
import { enriquecer, resumo, type Revisao } from './provas.ts'
import { emDev } from './ambiente.ts'
import { guardarRevisoesGrok, pesquisaGrok } from './revisao-grok.ts'
import { chaveProducao } from './grok-producao.ts'
import { contextoGrok } from './fila-grok.ts'
import { filaPistas } from './pistas.ts'
import type { LogPedido } from './logs.ts'
import { guardarMarcas, prepararMarcas, type PlanoMarcas } from './marcas.ts'

export type Ronda = Omit<Awaited<ReturnType<typeof observar>>, 'fila'> & {
  marcas?: PlanoMarcas
  fila?: Espera[]
  hora?: string
  inicio: string
  id: string
}
const existe = (db: Base, nome: string) =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(nome)

export function concluida(db: Base, hora: string) {
  return (
    existe(db, 'recolhas') &&
    !!db.prepare("SELECT 1 FROM recolhas WHERE json_extract(relatorio,'$.hora')=? LIMIT 1").get(hora)
  )
}
// A versão pública é a única origem dos dados para o leitor. O SQLite compara
// as serializações habituais sem transportar o rascunho ou consultar o histórico.
// Em versões antigas, com chaves noutra ordem, mantém-se a comparação estrutural.
export function paraAcompanhamento(db: Base) {
  const linhas = db.prepare(`SELECT id,versao,estado,publicada,atualizada,visivel,
    CASE WHEN visivel=trabalho OR json_remove(visivel,'$.automatica')=trabalho
      THEN NULL ELSE trabalho END AS comparar
    FROM fichas WHERE estado IN ('Publicada','Por validar') AND publicada IS NOT NULL AND visivel IS NOT NULL
    ORDER BY atualizada DESC,rowid DESC`)
  const registos: Registo[] = []
  for (const linha of linhas.iterate()) {
    if (!linha.publicada) continue
    const id = String(linha.id)
    const { automatica, ...publica } = JSON.parse(String(linha.visivel)) as Ficha & { automatica?: boolean }
    const trabalho = comDecisao(id, publica)
    if (
      linha.comparar !== null &&
      !isDeepStrictEqual(trabalho, comDecisao(id, JSON.parse(String(linha.comparar))))
    )
      continue
    registos.push({
      id,
      versao: Number(linha.versao),
      estado: linha.estado as Registo['estado'],
      publicada: String(linha.publicada),
      atualizada: String(linha.atualizada),
      trabalho,
    })
  }
  return registos
}

function cacheAgente(db: Base) {
  const cache = new Map<string, Leitura>()
  if (existe(db, 'leituras_agente')) {
    for (const linha of db.prepare('SELECT dados FROM leituras_agente').all()) {
      const l: Leitura = JSON.parse(String(linha.dados))
      cache.set(l.chave, l)
    }
  }
  return cache
}

// Esta ação privada usa o leitor e as regras da ronda normal. Nunca chama
// integrar(), que poderia criar ou alterar notícias, nem toca na BD do ensaio.
export async function reverGrok(db: Base, log?: LogPedido) {
  if (!emDev(process.env) && !chaveProducao()) throw Error('Conector indisponível.')
  const agora = Date.now()
  const fila = filaPistas(db, agora)
  const grok = pesquisaGrok(
    fila.pendentes,
    agora,
    contextoGrok(
      db,
      fila.pendentes.filter((p) => p.canal === 'grok').map((p) => p.id),
    ),
  )
  if (!grok) return []
  const fontes = fontesAtivas().filter(
    (f) => f.id === 'F67' || (['Oficial', 'Imprensa'].includes(f.tipo) && !['F31', 'F43'].includes(f.id)),
  )
  const pausas = new Map([...cacheAgente(db)].filter(([, l]) => l.retomarEm && l.retomarEm > agora))
  const ronda = await observar(paraAcompanhamento(db), pausas, agora, fontes, {
    manual: true,
    apenasGrok: true,
    grok,
    pistas: {
      pendentes: fila.pendentes.filter((p) => grok.sinais.has(p.fonte)),
      arquivadas: fila.arquivadas,
    },
  })
  log?.fontesGrok(ronda.resultados, [...grok.sinais.keys(), ...grok.referencias])
  const revisoes = ronda.verificacoesGrok ?? []
  transacao(db, () => {
    guardarRevisoesGrok(db, revisoes)
    associarPistas(db, true)
  })
  return revisoes
}

// Ação editorial explícita. Não integra as seleções do importador público,
// não marca a hora agendada e nunca chama publicarAutomaticamente ou aplicar.
export async function investigarFila(db: Base, texto = '', log?: LogPedido) {
  const agora = Date.now()
  const fila = filaPistas(db, agora)
  const notas = lerNotas(texto, fila.pendentes)
  if (!fila.pendentes.length) throw new ErroEditorial('Não há pistas pendentes para investigar.')
  const grok = pesquisaGrok(
    fila.pendentes,
    agora,
    contextoGrok(
      db,
      fila.pendentes.filter((p) => p.canal === 'grok').map((p) => p.id),
    ),
  )
  const fontes = fontesAtivas().filter(
    (f) => f.id === 'F67' || (['Oficial', 'Imprensa'].includes(f.tipo) && !['F31', 'F43'].includes(f.id)),
  )
  log?.fase('fontes')
  const ronda = await observar(paraAcompanhamento(db), cacheAgente(db), agora, fontes, {
    manual: true,
    apenasInvestigacao: true,
    grok,
    pistas: { pendentes: fila.pendentes, arquivadas: fila.arquivadas },
  })
  const marcas = await prepararMarcas(db, [], agora, {
    apenasPrivadas: true,
    investigacao: ronda.investigacao,
  })
  log?.fase('integracao')
  const resultado = transacao(db, () => {
    guardarRevisoesGrok(db, ronda.verificacoesGrok)
    // Partilhar os períodos de espera. A triagem privada não substitui a cache de IA.
    const pausas = ronda.leituras.filter((l) => l.retomarEm && l.retomarEm > agora)
    if (pausas.length)
      guardarLeituras(db, {
        ...ronda,
        fila: undefined,
        leituras: pausas,
        id: 'privada',
        inicio: new Date(agora).toISOString(),
      })
    const analise = aplicarInvestigacao(db, ronda, notas, true)
    guardarMarcas(db, marcas)
    return analise
  })
  log?.investigar(resultado)
  return resultado
}

// Ação privada separada da recolha e do reprocessamento de pistas.
// Nem importa notícias, nem publica, nem altera o estado editorial das fichas.
export async function completarRascunhos(db: Base, texto = '', log?: LogPedido) {
  const alvos = alvosRascunhos(db)
  if (!alvos.length) throw new ErroEditorial('Não há rascunhos privados para investigar.')
  const notas = lerReferencias(texto, alvos)
  const agora = Date.now()
  const fontes = fontesAtivas().filter(
    (f) => ['Oficial', 'Imprensa'].includes(f.tipo) && !['F31', 'F43'].includes(f.id),
  )
  log?.fase('fontes')
  const ronda = await observar(paraAcompanhamento(db), cacheAgente(db), agora, fontes, {
    manual: true,
    apenasInvestigacao: true,
    rascunhos: alvos,
  })
  const marcas = await prepararMarcas(db, [], agora, { apenasPrivadas: true })
  log?.fase('integracao')
  const resultado = transacao(db, () => {
    const pausas = ronda.leituras.filter((l) => l.retomarEm && l.retomarEm > agora)
    if (pausas.length)
      guardarLeituras(db, {
        ...ronda,
        fila: undefined,
        leituras: pausas,
        id: 'rascunhos',
        inicio: new Date(agora).toISOString(),
      })
    const analise = aplicarRascunhos(db, ronda.estudos ?? [], ronda.resultados, notas, true)
    guardarMarcas(db, marcas)
    return analise
  })
  log?.rascunhosTratados(resultado)
  return resultado
}

export async function preparar(db: Base, id: string, hora?: string, oidc?: string): Promise<Ronda> {
  const inicio = new Date().toISOString()
  const cache = cacheAgente(db)
  const pistas = filaPistas(db)
  const registos = paraAcompanhamento(db)
  const fila: Espera[] = existe(db, 'fila_agente')
    ? JSON.parse(String(db.prepare('SELECT dados FROM fila_agente WHERE id=1').get()?.dados ?? '[]'))
    : []
  return {
    id,
    hora,
    inicio,
    ...(await observar(registos, cache, Date.now(), undefined, {
      manual: !hora,
      rascunhos: alvosRascunhos(db),
      fila,
      pistas,
      grok:
        emDev(process.env) || chaveProducao()
          ? pesquisaGrok(
              pistas.pendentes,
              Date.now(),
              contextoGrok(
                db,
                pistas.pendentes.filter((p) => p.canal === 'grok').map((p) => p.id),
              ),
            )
          : undefined,
      ia: process.env.VERCEL_ENV === 'production' ? { token: oidc } : undefined,
    })),
  }
}

// Chamadas exclusivamente dentro da transação do relatório e dos índices de origens.
export function guardarLeituras(db: Base, ronda: Ronda) {
  // A recolha manual partilha o trabalho já feito, sem marcar uma hora como concluída.
  if (ronda.fila) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS fila_agente (id INTEGER PRIMARY KEY CHECK(id=1), inicio TEXT NOT NULL, dados TEXT NOT NULL CHECK(json_valid(dados))) STRICT',
    )
    const escrita = db
      .prepare(
        `INSERT INTO fila_agente VALUES (1,?,?)
      ON CONFLICT(id) DO UPDATE SET inicio=excluded.inicio,dados=excluded.dados
      WHERE fila_agente.inicio <= excluded.inicio`,
      )
      .run(ronda.inicio, JSON.stringify(ronda.fila))
    if (!escrita.changes) return
  }
  db.exec(
    'CREATE TABLE IF NOT EXISTS leituras_agente (chave TEXT PRIMARY KEY, dia TEXT NOT NULL, dados TEXT NOT NULL) STRICT',
  )
  const guardar = db.prepare('INSERT OR REPLACE INTO leituras_agente VALUES (?,?,?)')
  for (const l of ronda.leituras) guardar.run(l.chave, l.dia, JSON.stringify(l))
  db.exec(
    "DELETE FROM leituras_agente WHERE dia < date('now','-31 days') OR chave NOT IN (SELECT chave FROM leituras_agente ORDER BY dia DESC, rowid DESC LIMIT 400)",
  )
}

// Os dois modos de acompanhamento preservam a versão pública e reabrem a revisão.
function guardarRevisao(
  db: Base,
  r: Registo,
  nova: Ficha,
  agora: string,
  visivel: string,
  automatica?: boolean,
) {
  db.exec(`CREATE TABLE IF NOT EXISTS revisoes_automaticas (
    ficha TEXT NOT NULL REFERENCES fichas(id), versao INTEGER NOT NULL,
    anterior TEXT NOT NULL CHECK(json_valid(anterior)), publicada TEXT NOT NULL,
    atualizada TEXT NOT NULL, estado TEXT NOT NULL, PRIMARY KEY(ficha,versao)
  ) STRICT;`)
  const original = JSON.stringify({ ...r.trabalho, ...(automatica ? { automatica: true } : {}) })
  db.prepare(
    'INSERT INTO revisoes_automaticas (ficha,versao,anterior,publicada,atualizada,estado) VALUES(?,?,?,?,?,?)',
  ).run(r.id, r.versao, original, r.publicada, r.atualizada, r.estado)
  const resultado = db
    .prepare(
      `UPDATE fichas SET estado='Por validar', versao=versao+1, trabalho=?, visivel=?, atualizada=?
    WHERE id=? AND versao=? AND estado IN ('Publicada','Por validar') AND visivel=?`,
    )
    .run(JSON.stringify(nova), JSON.stringify({ ...nova, automatica: true }), agora, r.id, r.versao, visivel)
  if (!resultado.changes) throw new ErroEditorial('A notícia já mudou. Volta a abrir a ficha.')
}

// Complemento de uma recolha no backoffice autenticado. Nunca faz pedidos ao URL introduzido.
export function completarRecolha(db: Base, id: string, autor: string, form: URLSearchParams) {
  transacao(db, () => {
    const r = obter(db, id)
    if (
      !r?.publicada ||
      r.versao !== Number(form.get('versao')) ||
      r.trabalho.emInvestigacao ||
      !['Publicada', 'Por validar'].includes(r.estado)
    )
      throw new ErroEditorial('A ficha já mudou ou não admite este seguimento.')
    const atual = db.prepare('SELECT visivel,trabalho FROM fichas WHERE id=?').get(id)
    const { automatica, ...visivel } = JSON.parse(String(atual?.visivel || '{}'))
    if (!atual?.visivel || !isDeepStrictEqual(visivel, JSON.parse(String(atual.trabalho))))
      throw new ErroEditorial('Há uma edição por concluir.')
    const campo = (k: string) => (form.get(k) ?? '').trim().replace(/\r\n?/g, '\n')
    const fonte = campo('fonte')
    const canal = fontesAtivas().find(
      (f) => ['Oficial', 'Imprensa'].includes(f.tipo) && endereco(fonte, f.url) === fonte,
    )
    const f = r.trabalho
    if (
      !canal ||
      db.prepare("SELECT 1 FROM fichas,json_each(trabalho,'$.fontes') WHERE value=? LIMIT 1").get(fonte)
    )
      throw new ErroEditorial('Indica uma nova fonte pública do catálogo editorial ativo.')
    const factos = campo('factos')
    if (form.get('conferido') !== 'sim' || !factos || f.factos.includes(factos))
      throw new ErroEditorial('Confirma a fonte e indica a novidade material deste incidente.')
    const detecao = campo('detecao')
    if (detecao && (contexto(f).detecao || detecao > f.data))
      throw new ErroEditorial('Revê a data de deteção. Não é possível substituir uma data conhecida.')
    const dados = campo('dados')
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean)
    const resposta = campo('resposta')
    const nova: Ficha = {
      ...f,
      ...(detecao ? { detecao } : {}),
      dados: [...new Set([...f.dados, ...dados])],
      fontes: [...f.fontes, fonte],
      factos: 'Atualização de ' + fecha(hoje()) + '. ' + factos + '\n\n' + f.factos,
      ...(resposta ? { resposta: [resposta, f.resposta].filter(Boolean).join('\n') } : {}),
    }
    validar(nova)
    const agora = new Date().toISOString()
    guardarRevisao(db, r, nova, agora, String(atual.visivel), automatica)
    db.prepare('INSERT INTO historico(ficha,versao,autor,instante,acao,motivo) VALUES (?,?,?,?,?,?)').run(
      id,
      r.versao + 1,
      autor,
      agora,
      'Recolha assistida',
      'Fonte adicional verificada · ' + canal.id + ' · ' + canal.nome,
    )
  })
}

export function aplicar(db: Base, rev: Revisao, ronda: Ronda) {
  const r = obter(db, rev.id)
  if (
    !r?.publicada ||
    r.trabalho.emInvestigacao ||
    r.versao !== rev.versao ||
    !['Publicada', 'Por validar'].includes(r.estado) ||
    !rev.provas.length ||
    rev.provas.some((p) => p.id !== r.id || p.versao !== r.versao)
  )
    return false
  const atual = db.prepare('SELECT visivel,trabalho FROM fichas WHERE id=?').get(r.id)
  if (!atual?.visivel) return false
  const { automatica, ...visivel } = JSON.parse(String(atual.visivel))
  if (!isDeepStrictEqual(visivel, JSON.parse(String(atual.trabalho)))) return false
  if (rev.sancao && fichaComProcesso(db, rev.id, rev.sancao, 'trabalho')) return false
  const agora = new Date().toISOString()
  const dia = new Date(agora).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' })
  const campos = [
    ...(rev.dados.length ? ['dados'] : []),
    ...(rev.medidas.length ? ['resposta'] : []),
    ...(rev.detecao ? ['detecao'] : []),
    ...(rev.confirmar ? ['certeza'] : []),
    ...(rev.sancao ? ['sancao'] : []),
  ]
  if (!campos.length) return false
  const chave = resumo(
    JSON.stringify([
      r.id,
      [...rev.dados].sort(),
      rev.medidas,
      rev.detecao,
      rev.confirmar,
      rev.sancao?.processo,
      rev.sancao?.valor,
      rev.sancao?.estado,
      rev.provas.map((p) => [p.url, p.data]).sort(),
    ]),
  )
  db.exec(`CREATE TABLE IF NOT EXISTS provas_agente (
    chave TEXT PRIMARY KEY, ficha TEXT NOT NULL REFERENCES fichas(id), versao INTEGER NOT NULL,
    ronda TEXT NOT NULL, consultada TEXT NOT NULL, campos TEXT NOT NULL, fontes TEXT NOT NULL
  ) STRICT`)
  if (db.prepare('SELECT 1 FROM provas_agente WHERE chave=?').get(chave)) return false
  let nova: Ficha
  try {
    nova = enriquecer(r.trabalho, rev, dia)
  } catch (e) {
    if (e instanceof ErroEditorial) return false
    throw e
  }
  guardarRevisao(db, r, nova, agora, String(atual.visivel), automatica)
  const urls = rev.provas.map((p) => ({ url: p.url, canal: p.canal, data: p.data }))
  db.prepare('INSERT INTO provas_agente VALUES (?,?,?,?,?,?,?)').run(
    chave,
    r.id,
    r.versao + 1,
    ronda.id,
    ronda.inicio,
    JSON.stringify(campos),
    JSON.stringify(urls),
  )
  db.prepare('INSERT INTO historico(ficha,versao,autor,instante,acao,motivo) VALUES (?,?,?,?,?,?)').run(
    r.id,
    r.versao + 1,
    'agente editorial',
    agora,
    'Atualização automática',
    'Campos revistos — ' +
      campos.join(', ') +
      '. Fontes — ' +
      rev.provas.map((p) => p.canal).join(', ') +
      '. Ronda ' +
      ronda.id +
      '.',
  )
  return true
}
export function anteriores(db: Base, id: string) {
  const lista = new Map<number, { ficha: Ficha; estado: string; atualizada: string }>()
  if (existe(db, 'revisoes_automaticas')) {
    for (const r of db
      .prepare(
        'SELECT versao,anterior,estado,atualizada FROM revisoes_automaticas WHERE ficha=? ORDER BY versao DESC LIMIT 20',
      )
      .all(id)) {
      lista.set(Number(r.versao) + 1, {
        ficha: JSON.parse(String(r.anterior)),
        estado: String(r.estado),
        atualizada: String(r.atualizada),
      })
    }
  }
  return lista
}
