import { ErroEditorial, hoje, type Ficha } from '../data/registro.ts'
import { atribuirMarca } from '../data/logotipos.ts'
import { inserirRascunho } from './editorial.ts'
import { associarPistas, fichasDasPistas } from './associacoes-pistas.ts'
import { nomesEntidade, limpar, mesmoPeriodo } from './nomes-pistas.ts'
import { casoThreat, referenciaEditorial } from './referencias-pistas.ts'
import { suficiente } from './provas.ts'
import type { Grupo } from './pesquisa-pistas.ts'
import type { Base } from './db.ts'
import type { Nota } from './notas-investigacao.ts'
import type { RevisaoGrok } from './revisao-grok.ts'
import type { MotivoPendente } from './pistas.ts'

type Parecer = {
  ficha?: string
  quando: string
  total: number
  motivo: string
  falta: string
  fontes: string[]
  nota?: Nota
}
type Resumo = {
  novasLigacoes: number
  pistas: number
  grupos: number
  criadas: { id: string; entidade: string }[]
  ligadas: number
  pendentes: number
  quando: string
  canais: number
  falhas: number
  canaisComFalha?: string[]
}
type Contexto = {
  investigacao?: Grupo[]
  verificacoesGrok?: RevisaoGrok[]
  triagem?: { motivos?: Map<string, MotivoPendente> }
  resultados: { id?: string; falhou: boolean }[]
}
const existe = (db: Base, tabela: string) =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(tabela)
export function pareceres(db: Base, ids: string[]) {
  const mapa = new Map<string, Parecer>()
  if (!ids.length || !existe(db, 'analise_pistas')) return mapa
  const ler = db.prepare('SELECT id,dados FROM analise_pistas WHERE id IN (SELECT value FROM json_each(?))')
  for (const r of ler.all(JSON.stringify(ids))) mapa.set(String(r.id), JSON.parse(String(r.dados)))
  return mapa
}
export function ultimaInvestigacao(db: Base, manual = false): Resumo | undefined {
  if (!existe(db, 'investigacoes')) return
  const r = db
    .prepare(
      'SELECT dados FROM investigacoes ' + (manual ? 'WHERE manual=1 ' : '') + 'ORDER BY seq DESC LIMIT 1',
    )
    .get()
  if (r) return JSON.parse(String(r.dados))
}

export function rascunhosInvestigacao(db: Base) {
  return db
    .prepare(
      "SELECT f.id,f.trabalho->>'$.entidade' AS entidade FROM fichas f JOIN historico h ON h.ficha=f.id AND h.versao=1 " +
        "WHERE f.estado='Rascunho' AND f.publicada IS NULL AND h.autor='investigação automática' ORDER BY h.seq DESC LIMIT 20",
    )
    .all()
    .map((row) => ({ id: String(row.id), entidade: String(row.entidade) }))
}

function decidir(g: Grupo, revisoes: RevisaoGrok[], nota?: Nota) {
  const provas = g.provas.filter((p) => p.exposicao)
  const cruzada = suficiente(provas)
  const ressalva =
    g.ressalvas.length ||
    nota?.tipo === 'ressalva' ||
    revisoes.some((r) => r.estado === 'negativa' || r.estado === 'conflito')
  const nacional = g.pistas.find((p) => p.canal === 'F67' && casoThreat(p.fonte))
  const sinal =
    nacional &&
    revisoes.some((r) => r.cobertura?.x === 'disponivel' && r.cobertura.threat === nacional.fonte) &&
    g.pistas.some((p) => /\b(?:exposicao|fuga|leak|dados|registos|sql)\b/.test(limpar(p.titulo)))
  const relato = nota?.tipo === 'relato' || !!provas.length || !!g.relatos.length
  const alegacao = !!sinal || nota?.tipo === 'alegacao'
  const fontes = [
    ...new Set([
      ...(nota ? [nota.fonte] : []),
      ...provas.map((p) => p.url),
      ...g.ressalvas,
      ...g.relatos,
      ...(nacional ? [nacional.fonte] : []),
    ]),
  ].slice(0, 8)
  const motivo = ressalva
    ? relato
      ? 'Versões divergentes sobre o acesso a dados.'
      : 'A fonte refere uma tentativa ou limita o impacto conhecido.'
    : cruzada
      ? provas.some((p) => p.oficial)
        ? 'O agente encontrou uma fonte oficial sobre exposição de dados.'
        : 'O agente encontrou origens jornalísticas independentes sobre exposição de dados.'
      : relato
        ? nota
          ? 'A redação juntou uma referência documental ao caso.'
          : 'Uma publicação identifica um possível acesso a dados pessoais.'
        : alegacao
          ? 'Alegação pública identificada. Repetições da alegação não constituem confirmação independente.'
          : nacional
            ? 'O alerta do THREAT.PT, por si só, não demonstra exposição de dados pessoais.'
            : 'Sem prova suficiente nas fontes consultadas.'
  const falta = ressalva
    ? 'Confrontar a resposta da entidade com novas provas antes de avançar.'
    : cruzada
      ? 'Conferir a correspondência, o alcance em Portugal e os dados afetados.'
      : 'Obter um comunicado da entidade ou uma confirmação independente do acesso a dados em Portugal.'
  return {
    motivo,
    falta: nota?.falta ?? falta,
    fontes,
    nota,
    abrir: !ressalva && !!g.nomes.length && !!fontes.length && (relato || alegacao),
    cruzada,
  }
}

function rascunho(g: Grupo, d: ReturnType<typeof decidir>): Ficha {
  const p = g.provas[0]
  const entidade = g.entidade
  const data = p?.data ?? g.pistas[0].data
  const categorias = [...new Set(g.provas.flatMap((p) => p.dados))].slice(0, 12)
  const dados = categorias.length ? ' As referências mencionam ' + categorias.join(', ') + '.' : ''
  const facto =
    d.nota?.facto ??
    (p
      ? 'Uma fonte ' +
        (p.oficial ? 'oficial' : 'jornalística') +
        ' descreve uma possível exposição de dados relacionada com ' +
        entidade +
        '.' +
        dados
      : 'Há um relato público de possível exposição de dados associado a ' +
        entidade +
        '. A origem e o alcance do incidente permanecem por confirmar.')
  return {
    entidade,
    data,
    setor: p?.setor ?? 'Por determinar',
    titulo:
      entidade +
      (d.cruzada ? ' · Exposição de dados em análise' : ' · Possível exposição de dados por esclarecer'),
    emInvestigacao: 'sim',
    risco: 'Por avaliar',
    certeza: 'Exposição por confirmar',
    factos: facto,
    impacto: d.falta,
    empresa: '',
    utilizador: '',
    agora: '',
    dados: categorias,
    fontes: d.fontes,
    canal: '',
  }
}

// O relatório fica no backoffice. Só saem contagens para os logs.
// Rever as chaves na transação, incluindo após um conflito de versão no Blob.
export function aplicarInvestigacao(
  db: Base,
  ronda: Contexto,
  notas = new Map<string, Nota>(),
  manual = false,
) {
  if (!db.isTransaction) throw new Error('Falta a transação editorial.')
  const grupos = ronda.investigacao ?? []
  const ids = grupos.flatMap((g) => g.pistas.map((p) => p.id))
  const rel: Resumo = {
    novasLigacoes: 0,
    pistas: 0,
    grupos: 0,
    criadas: [],
    ligadas: 0,
    pendentes: 0,
    quando: new Date().toISOString(),
    canais: ronda.resultados.length,
    falhas: ronda.resultados.filter((f) => f.falhou).length,
    canaisComFalha: ronda.resultados.flatMap((f) =>
      f.falhou && f.id && /^F\d{2,4}$/.test(f.id) ? [f.id] : [],
    ),
  }
  if (!existe(db, 'pistas') || !ids.length) return rel
  db.exec(
    'CREATE TABLE IF NOT EXISTS analise_pistas (' +
      'id TEXT PRIMARY KEY REFERENCES pistas(id) ON DELETE CASCADE, dados TEXT NOT NULL CHECK(json_valid(dados))' +
      ') STRICT, WITHOUT ROWID; CREATE TABLE IF NOT EXISTS investigacoes (' +
      'seq INTEGER PRIMARY KEY, manual INTEGER NOT NULL, dados TEXT NOT NULL CHECK(json_valid(dados))) STRICT',
  )
  const guardar = db.prepare('INSERT OR REPLACE INTO analise_pistas(id,dados) VALUES (?,?)')
  const anteriores = pareceres(db, ids)
  const abertas = new Map(
    db
      .prepare(
        'SELECT id,titulo,data,fonte FROM pistas WHERE arquivada=0 AND id IN (SELECT value FROM json_each(?))',
      )
      .all(JSON.stringify(ids))
      .map((p) => [String(p.id), p]),
  )
  const versoes = new Map((ronda.verificacoesGrok ?? []).map((v) => [v.id, v]))
  const verificar = existe(db, 'verificacoes_grok')
    ? db.prepare('SELECT quando FROM verificacoes_grok WHERE id=?')
    : undefined
  rel.novasLigacoes = associarPistas(db)
  const ligacoes = fichasDasPistas(db, ids)
  const alvos = db
    .prepare(
      "SELECT id,estado,trabalho->>'$.entidade' AS entidade,trabalho->>'$.data' AS data,trabalho->>'$.incidente' AS incidente,trabalho->'$.fontes' AS fontes FROM fichas",
    )
    .all()
    .map((row) => ({
      id: String(row.id),
      estado: String(row.estado),
      data: String(row.data),
      incidente: row.incidente ? String(row.incidente) : undefined,
      nomes: nomesEntidade(String(row.entidade)),
      fontes: (JSON.parse(String(row.fontes)) as string[]).map(referenciaEditorial).filter(Boolean),
    }))
  for (const g of grupos) {
    if (
      !g.pistas.length ||
      g.pistas.some((p) => {
        const atual = abertas.get(p.id)
        const rev = versoes.get(p.id)
        return (
          !atual ||
          atual.fonte !== p.fonte ||
          atual.titulo !== p.titulo ||
          atual.data !== p.data ||
          (p.canal === 'grok' && (!rev || verificar?.get(p.id)?.quando !== rev.quando))
        )
      })
    )
      continue
    const revisoes = g.pistas.flatMap((p) => versoes.get(p.id) ?? [])
    const nota = g.pistas.map((p) => notas.get(p.id) ?? anteriores.get(p.id)?.nota).find(Boolean)
    const d = decidir(g, revisoes, nota)
    const urls = new Set(d.fontes.map(referenciaEditorial).filter(Boolean))
    const diretas = new Set(g.pistas.flatMap((p) => ligacoes.get(p.id)?.id ?? []))
    const candidatas = alvos.filter(
      (f) =>
        diretas.has(f.id) ||
        f.fontes.some((url) => urls.has(url)) ||
        (g.nomes.some((n) => f.nomes.includes(n)) &&
          g.pistas.some(
            (p) => mesmoPeriodo(p, f) || Math.abs(Date.parse(p.data) - Date.parse(f.data)) <= 30 * 86400000,
          )),
    )
    const conflito =
      candidatas.length > 1 || candidatas.some((f) => ['Retirada', 'Rejeitada'].includes(f.estado))
    const alvo = candidatas[0]
    let ficha =
      !conflito && alvo && (diretas.has(alvo.id) || alvo.fontes.some((url) => urls.has(url)))
        ? alvo.id
        : undefined
    const evitar = conflito || (alvo && !ficha) || g.provas.some((p) => p.id && p.id !== ficha)
    let criada = false
    if (!ficha && !evitar && d.abrir && g.pistas.every((p) => p.data <= hoje())) {
      const f = atribuirMarca(rascunho(g, d))
      try {
        ficha = inserirRascunho(db, f, 'investigação automática')
        rel.criadas.push({ id: ficha, entidade: f.entidade })
        alvos.push({
          id: ficha,
          estado: 'Rascunho',
          data: f.data,
          incidente: undefined,
          nomes: g.nomes,
          fontes: f.fontes.map(referenciaEditorial).filter(Boolean),
        })
        criada = true
      } catch (e) {
        if (!(e instanceof ErroEditorial)) throw e
        d.motivo = 'Os dados da proposta não passaram a validação editorial.'
        d.falta = 'Rever os campos e as referências antes de criar a ficha.'
      }
    }
    rel.grupos++
    for (const p of g.pistas) {
      const causa = ronda.triagem?.motivos?.get(p.id)
      const estado = versoes.get(p.id)?.estado
      const indisponivel = causa === 'fonte_indisponivel' || estado === 'indisponivel'
      const adiada = causa === 'adiada' || estado === 'adiada'
      const ligada = ligacoes.get(p.id)?.id ?? ficha
      const motivo =
        (criada
          ? 'Rascunho privado criado. '
          : ligada
            ? 'Ficha existente preservada. '
            : evitar
              ? 'Há uma possível correspondência. Evitou-se a duplicação. '
              : '') +
        d.motivo +
        (indisponivel ? ' Referência inacessível.' : adiada ? ' Leitura adiada.' : '')
      const falta =
        evitar && !ligada
          ? 'Distinguir os episódios e confirmar a data do incidente antes de associar.'
          : indisponivel && !ligada
            ? 'Voltar a consultar a fonte ou procurar uma origem alternativa.'
            : ligada && !criada
              ? 'Verificar se há factos novos para acrescentar à ficha. ' + d.falta
              : d.falta
      const parecer: Parecer = {
        quando: rel.quando,
        total: g.pistas.length,
        motivo,
        falta,
        fontes: d.fontes,
        nota,
        ficha: !evitar && ligada && g.nomes.length ? ligada : undefined,
      }
      guardar.run(p.id, JSON.stringify(parecer))
      rel.pistas++
      if (ligada && !criada) rel.ligadas++
      if (!ligada) rel.pendentes++
    }
  }
  rel.novasLigacoes += associarPistas(db)
  db.prepare('INSERT INTO investigacoes(manual,dados) VALUES (?,?)').run(Number(manual), JSON.stringify(rel))
  db.exec(
    'DELETE FROM investigacoes WHERE seq NOT IN (SELECT seq FROM investigacoes ORDER BY seq DESC LIMIT 30)',
  )
  return rel
}
