import { isDeepStrictEqual } from 'node:util'
import { categorias } from '../data/categorias.ts'
import { camposCoima } from '../data/sancoes.ts'
import { arquivo, edicao } from './arquivo.ts'
import { aplicarRevisoes } from './atualizacao-20261230.ts'
import { amostra } from '../../scripts/amostra.ts'
import { identificador, validar, type Ficha } from '../data/registro.ts'
import { transacao, type Base } from './db.ts'
import { comDecisao } from './decisoes.ts'
import { aplicarInvestigacao } from './investigacao.ts'
import { aplicarRascunhos, type BalancoRascunhos } from './rascunhos.ts'
import { publicarAutomaticamente } from './editorial.ts'
import {
  concluirPistas,
  guardarPistas,
  idPublica,
  reabrirPistas,
  referencia,
  type TriagemPistas,
} from './pistas.ts'
import { admiteAlternativa, alternativa, consumoSeguro, principal } from './inteligencia.ts'
import { aplicar, guardarLeituras, type Ronda } from './ronda.ts'
import { guardarRevisoesGrok } from './revisao-grok.ts'
import { pistaPublica } from './provas.ts'
import { medirFontes, type MedicaoFonte } from './saude-fontes.ts'
import { fonteConsultada, porDominio, contar, type Dominio } from './ligacoes.ts'
import { tipos, type Resultado } from './fontes.ts'
import { guardarMarcas } from './marcas.ts'
import { atribuirMarca } from '../data/logotipos.ts'

export interface Relatorio {
  rascunhosPrivados?: BalancoRascunhos
  investigacao?: { pistas: number; grupos: number; rascunhos: number; ligadas: number; pendentes: number }
  logotipos?: ReturnType<typeof guardarMarcas>
  triagemPistas?: TriagemPistas
  quando: string
  ia?: Ronda['ia']
  // Só em memória até à confirmação da escrita. O histórico e a API mantêm o resumo.
  readonly alteracoes?: ReturnType<typeof relerAlteracoes>
  iniciativa: 'manual' | 'diária' | 'horária'
  hora?: string
  dominios?: Dominio[]
  medicoes?: MedicaoFonte[]
  // Diagnóstico das alternativas e pausas disponível apenas no histórico editorial.
  acessos?: Record<string, { indicesDiario?: number; apenasVideos?: boolean; retomarApos?: string }>
  ronda?: string
  atualizadas?: number
  pendentes?: number
  fontes: {
    nome: string
    lidas: number
    selecionadas: number
    pistas?: number
    falhou: boolean
    incompletas?: number
    inalterada?: boolean
    id?: string
  }[]
  pistas?: number
  publicadas: number
  iniciais: number
  historicas?: number
  repetidas: number
}

export function alteracoesConfirmadas(relatorio: Relatorio) {
  return relatorio.alteracoes ?? []
}

const camposPublicos: (keyof Ficha)[] = [
  'entidade',
  'titulo',
  'setor',
  'data',
  'risco',
  'certeza',
  'dados',
  'factos',
  'impacto',
  'empresa',
  'utilizador',
  'agora',
  'fontes',
  'canal',
  'tipo',
  'regiao',
  'incidente',
  'detecao',
  'fornecedor',
  'resposta',
  'certificacao',
  'fonteCertificado',
  'logotipo',
  'sancao',
  'emInvestigacao',
]
const rotulos = new Set<string>([
  ...tipos.map(([, nome]) => nome),
  ...categorias.map((c) => c.nome),
  'Certidões do registo automóvel',
  'Dados por especificar',
])

// Apenas identificadores editoriais e títulos públicos curtos. Rejeitar contactos, URLs,
// números longos (mesmo separados) e texto livre dos artigos ou de edições privadas.
function rotuloPublico(s: string) {
  if (
    /^[\p{L}\p{M}0-9 ,.'’“”()·&–-]{1,140}$/u.test(s) &&
    s.replace(/\D/g, '').length < 7 &&
    !/(?:www\.|[\p{L}\d]\.[\p{L}]{2,}\b)/iu.test(s)
  )
    return s
}

// O histórico delimita a operação, incluindo a primeira importação. Uma só leitura
// confirma as versões publicadas e permite comparar a ficha anterior sem a registar.
function relerAlteracoes(db: Base, seq: number, resultados: Resultado[], ronda?: Ronda) {
  const temRevisoes = !!db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='revisoes_automaticas'")
    .get()
  const linhas = db
    .prepare(
      `SELECT h.acao,h.ficha,h.versao,f.estado,f.visivel,f.trabalho,f.publicada,
    ${temRevisoes ? 'a.anterior,a.estado AS anterior_estado' : 'NULL AS anterior,NULL AS anterior_estado'}
    FROM historico h LEFT JOIN fichas f ON f.id=h.ficha AND f.versao=h.versao
    ${temRevisoes ? 'LEFT JOIN revisoes_automaticas a ON a.ficha=h.ficha AND a.versao=h.versao-1' : ''}
    WHERE h.seq>? AND h.acao IN ('Publicação automática','Atualização automática') ORDER BY h.seq`,
    )
    .all(seq)
  return linhas.map((linha) => {
    const edicao = linha.acao === 'Atualização automática'
    const { automatica, ...f } = JSON.parse(String(linha.visivel || '{}')) as Ficha & { automatica?: boolean }
    if (
      !linha.publicada ||
      linha.estado !== 'Por validar' ||
      automatica !== true ||
      !isDeepStrictEqual(f, JSON.parse(String(linha.trabalho))) ||
      (edicao && !linha.anterior)
    )
      throw new Error('Não foi possível confirmar a versão pública da notícia.')
    const antes: Ficha | undefined = linha.anterior ? JSON.parse(String(linha.anterior)) : undefined
    const campos = camposPublicos.filter((k) => !isDeepStrictEqual(antes?.[k], f[k]))
    const provas = ronda?.revisoes.find(
      (rev) => rev.id === linha.ficha && rev.versao + 1 === linha.versao,
    )?.provas
    const urls = provas?.map((p) => p.url) ?? f.fontes.filter((url) => !antes?.fontes.includes(url))
    if (campos.includes('sancao') && f.sancao?.fonte) urls.push(f.sancao.fonte)
    const canais =
      provas?.map((p) => p.canal) ??
      resultados
        .filter((r) => r.selecionadas.some((n) => n.fontes.some((url) => urls.includes(url))))
        .map((r) => r.id)
    const { coima_estado, coima_eur } = camposCoima(f.sancao)
    return {
      id: String(linha.ficha),
      versao: Number(linha.versao),
      acao: edicao ? 'atualizada' : 'criada',
      entidade: rotuloPublico(f.entidade),
      titulo: rotuloPublico(f.titulo),
      estado_anterior: linha.anterior_estado ?? (linha.versao === 2 ? 'Rascunho' : null),
      estado_novo: linha.estado,
      campos,
      fontes: [...new Set(canais.filter((c) => c && /^(?:F\d{2,4}|entidade)$/.test(c)))],
      dominios: [...new Set(urls.filter((u) => URL.canParse(u)).map((u) => new URL(u).hostname))],
      valores: {
        data: f.data,
        risco: f.risco,
        certeza: f.certeza,
        ...(campos.includes('detecao') && { detecao: f.detecao ?? null }),
        ...(campos.includes('incidente') && { incidente: f.incidente ?? null }),
        dados: f.dados.filter((d) => rotulos.has(d) && !antes?.dados.includes(d)),
        ...(campos.includes('sancao') ? { coima_estado, coima_eur } : {}),
      },
    }
  })
}

// Nunca propagar respostas do modelo, identificadores do fornecedor ou mensagens de erro.
export function resumoIA(ia: NonNullable<Relatorio['ia']>) {
  const contador = (n: number) => (Number.isSafeInteger(n) && n >= 0 ? n : 0)
  return {
    modelo: ia.modelo === principal || ia.modelo === alternativa ? ia.modelo : 'outro',
    pedidos: contador(ia.pedidos),
    analisados: contador(ia.analisados),
    falhas: contador(ia.falhas),
    pendentes: contador(ia.pendentes),
    estado:
      /^(sem_novidades|concluida|parcial|sem_acesso|sem_creditos|erro|limite|timeout|http_\d{3}|resposta_invalida|formato_gateway|recusada|incompleta|rede_ia)$/.test(
        ia.estado,
      )
        ? ia.estado
        : 'erro',
  }
}

function chave(link: string) {
  const u = new URL(link)
  const dominio = u.hostname.replace(/^www\./, '')
  const id = u.hostname === 'www.rtp.pt' && u.pathname.match(/_([a-z]\d+)$/i)?.[1]
  if (id) return dominio + '/' + id
  const caminho = dominio + u.pathname.replace(/\/+$/, '')
  // As referências externas e os identificadores de artigo requerem parâmetros.
  if (!u.search) return caminho
  const externa = referencia(link)
  if (externa) return externa.id
  const parametros = new URLSearchParams(
    [...u.searchParams].filter(([k, v]) => /^(?:p|id|articleid)$/i.test(k) && /^\d+$/.test(v)),
  )
  parametros.sort()
  return caminho + (parametros.size ? '?' + parametros.toString() : '')
}
const nomeBase = (nome: string) => identificador(nome).replace(/-portugal$/, '')
const trintaDias = 30 * 86400000
function proximas(a: Ficha, b: Ficha) {
  return (
    nomeBase(a.entidade) === nomeBase(b.entidade) &&
    Math.abs(Date.parse(a.data) - Date.parse(b.data)) <= trintaDias
  )
}

// Uma ronda sem candidatos só precisa das origens. Construir este índice uma
// vez, à primeira fonte desconhecida, com a mesma preferência pela ficha mais recente.
function porEntidade(db: Base) {
  const grupos = new Map<string, { id: string; data: number }[]>()
  const consulta = db.prepare(`SELECT id, json_extract(trabalho,'$.entidade') AS entidade,
    json_extract(trabalho,'$.data') AS data FROM fichas ORDER BY atualizada DESC,rowid DESC`)
  for (const linha of consulta.iterate()) {
    const nome = nomeBase(String(linha.entidade))
    const grupo = grupos.get(nome) ?? []
    grupo.push({ id: String(linha.id), data: Date.parse(String(linha.data)) })
    grupos.set(nome, grupo)
  }
  return (f: Ficha) => {
    const data = Date.parse(f.data)
    return grupos.get(nomeBase(f.entidade))?.find((r) => Math.abs(r.data - data) <= trintaDias)?.id
  }
}
const iniciais = new Map(amostra.map((f) => [JSON.stringify(f), f]))

// O índice só vive dentro da transação. Conserva a primeira associação, mesmo se
// uma edição retirar o URL, e torna as novas chaves visíveis na própria ronda.
function indiceOrigens(db: Base) {
  const consulta = db.prepare('SELECT chave,ficha FROM origens')
  consulta.setReturnArrays(true)
  const fichas = new Map(consulta.all() as unknown as [string, string][])
  const inserir = db.prepare('INSERT INTO origens(chave,ficha) VALUES (?,?)')
  return {
    obter: (url: string) => fichas.get(url),
    associar(url: string, id: string) {
      if (fichas.has(url)) return
      inserir.run(url, id)
      fichas.set(url, id)
    },
  }
}

// Importação única por edição, sob a mesma transação da recolha ou da migração.
// Uma correspondência também protege uma ficha já retirada, editada ou em preparação.
function importarArquivo(db: Base, indice?: ReturnType<typeof indiceOrigens>) {
  db.exec('CREATE TABLE IF NOT EXISTS edicoes (edicao TEXT PRIMARY KEY) STRICT')
  if (!db.prepare('INSERT OR IGNORE INTO edicoes(edicao) VALUES (?)').run(edicao).changes) return 0
  const origens = indice ?? indiceOrigens(db)
  const existe = db.prepare(`SELECT id FROM fichas WHERE id = ?
    OR (json_extract(trabalho, '$.entidade') = ?
      AND abs(julianday(json_extract(trabalho, '$.data')) - julianday(?)) <= 30)
    OR EXISTS (SELECT 1 FROM json_each(trabalho, '$.fontes') WHERE value IN (SELECT value FROM json_each(?)))
    LIMIT 1`)
  let total = 0
  for (const f of arquivo) {
    const urls = f.fontes.map(chave)
    const anterior =
      urls.map(origens.obter).find(Boolean) ??
      existe.get(identificador(f.entidade) + '-' + f.data, f.entidade, f.data, JSON.stringify(f.fontes))?.id
    const id = anterior ? String(anterior) : publicarAutomaticamente(db, f, undefined, edicao)!
    if (!anterior) total++
    for (const url of urls) origens.associar(url, id)
  }
  aplicarRevisoes(db, edicao)
  return total
}

// Bases da versão anterior já passaram pela primeira recolha. Numa leitura da
// Vercel a migração é preparada na cópia em memória. Só uma operação de escrita autenticada persiste o resultado.
export function atualizarArquivo(db: Base) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='origens'").get()) return 0
  return transacao(db, () => importarArquivo(db))
}

export function relatorios(db: Base): Relatorio[] {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='recolhas'").get()) return []
  return db
    .prepare('SELECT relatorio FROM recolhas ORDER BY id DESC LIMIT 10')
    .all()
    .map((r) => JSON.parse(String(r.relatorio)))
}

export function integrar(
  db: Base,
  resultados: Resultado[],
  iniciativa: Relatorio['iniciativa'],
  apenasPistas = false,
  contexto?: Ronda | Pick<Ronda, 'id'>,
): Relatorio {
  const ronda = !apenasPistas && contexto && 'revisoes' in contexto ? contexto : undefined
  // Recalcular em cada tentativa. Um conflito no Blob não pode duplicar os contadores.
  const dominios = porDominio(resultados)
  const relatorio: Relatorio = {
    ...(dominios.size ? { dominios: [...dominios.values()] } : {}),
    quando: new Date().toISOString(),
    iniciativa,
    ...(contexto ? { ronda: contexto.id } : {}),
    ...(ronda?.ia && {
      ia: {
        ...resumoIA(ronda.ia),
        ...consumoSeguro(ronda.ia),
        ...(ronda.ia.modelo === alternativa &&
          ronda.ia.pedidos === 2 &&
          ronda.ia.motivoAlternativa &&
          admiteAlternativa(ronda.ia.motivoAlternativa) && { motivoAlternativa: ronda.ia.motivoAlternativa }),
      },
    }),
    ...(ronda ? { hora: ronda.hora, atualizadas: 0, pendentes: 0 } : {}),
    fontes: resultados
      .filter(fonteConsultada)
      .map(({ nome, lidas, selecionadas, falhou, pistas, incompletas, id, inalterada }) => ({
        id,
        incompletas,
        inalterada,
        nome,
        lidas,
        selecionadas: selecionadas.length,
        pistas: pistas?.length,
        falhou,
      })),
    publicadas: 0,
    iniciais: 0,
    repetidas: 0,
  }
  return transacao(db, () => {
    // O editor pode ter arquivado uma pista enquanto o agente lia as fontes.
    const plano = ronda?.triagem
    const reabertas = reabrirPistas(db, plano?.reabrir)
    const arquivadas = new Set<string>()
    if (plano?.emLeitura.size && db.prepare("SELECT 1 FROM sqlite_master WHERE name='pistas'").get()) {
      for (const p of db
        .prepare('SELECT id FROM pistas WHERE arquivada=1 AND id IN (SELECT value FROM json_each(?))')
        .all(JSON.stringify([...plano.emLeitura])))
        arquivadas.add(String(p.id))
    }
    const cancelada = (url: string) => arquivadas.size > 0 && arquivadas.has(idPublica(url))
    const seq = Number(db.prepare('SELECT coalesce(max(seq),0) AS n FROM historico').get()!.n)
    // A migração também se aplica a bases já existentes no Blob.
    db.exec('CREATE TABLE IF NOT EXISTS recolhas (id INTEGER PRIMARY KEY, relatorio TEXT NOT NULL) STRICT')
    if (!apenasPistas) {
      db.exec(
        'CREATE TABLE IF NOT EXISTS origens (chave TEXT PRIMARY KEY, ficha TEXT NOT NULL REFERENCES fichas(id)) STRICT',
      )
      const origens = indiceOrigens(db)
      relatorio.historicas = importarArquivo(db, origens)
      relatorio.publicadas += relatorio.historicas
      const existentes = db
        .prepare(
          `SELECT id, trabalho->'$.fontes' AS fontes,
        CASE WHEN versao=1 AND estado='Rascunho' THEN trabalho END AS rascunho
        FROM fichas ORDER BY atualizada DESC,rowid DESC`,
        )
        .all()
      for (const linha of existentes) {
        const id = String(linha.id)
        for (const url of JSON.parse(String(linha.fontes))) origens.associar(chave(url), id)
        // Apenas as seis fichas fornecidas pelo projeto, com texto e autoria originais.
        const inicial = linha.rascunho && iniciais.get(String(linha.rascunho))
        if (inicial && publicarAutomaticamente(db, comDecisao(id, inicial), { id })) {
          relatorio.iniciais++
          relatorio.publicadas++
        }
      }
      let proxima: ReturnType<typeof porEntidade> | undefined
      const novas: Ficha[] = []
      for (const canal of resultados) {
        if (canal.falhou) continue
        for (const f of canal.selecionadas) {
          if (f.fontes.some(cancelada)) continue
          validar(f)
          const urls = f.fontes.map(chave)
          const conhecida = urls.map(origens.obter).find(Boolean) ?? (proxima ??= porEntidade(db))(f)
          if (conhecida) {
            relatorio.repetidas++
            contar(dominios, 'repetidas', f.fontes)
            // Uma coincidência de nome e mês não prova que o episódio é o mesmo.
            // Nunca vincular esses URLs a um rascunho ou a uma ficha retirada.
            if (plano) {
              for (const url of f.fontes)
                (canal.pistas ??= []).push(pistaPublica(url, f.data, 'Verificar correspondência editorial'))
            } else for (const url of urls) origens.associar(url, conhecida)
            continue
          }
          const conjunto = novas.find(
            (a) => proximas(a, f) || a.fontes.some((url) => urls.includes(chave(url))),
          )
          if (conjunto) {
            relatorio.repetidas++
            contar(dominios, 'repetidas', f.fontes)
            conjunto.fontes = [...new Set([...conjunto.fontes, ...f.fontes])].slice(0, 8)
          } else novas.push({ ...f })
        }
      }
      for (const f of novas) {
        const id = publicarAutomaticamente(db, atribuirMarca(f))!
        contar(dominios, 'publicadas', f.fontes)
        for (const url of f.fontes) origens.associar(chave(url), id)
        relatorio.publicadas++
      }
      if (ronda) {
        guardarLeituras(db, ronda)
        if (ronda.estudos?.length)
          relatorio.rascunhosPrivados = aplicarRascunhos(db, ronda.estudos, resultados)
        for (const rev of ronda.revisoes) {
          const conflito = rev.provas.some((p) => {
            const anterior = origens.obter(chave(p.url))
            return anterior && anterior !== rev.id
          })
          if (!conflito && !rev.provas.some((p) => cancelada(p.url)) && aplicar(db, rev, ronda)) {
            relatorio.atualizadas!++
            contar(
              dominios,
              'atualizadas',
              rev.provas.map((p) => p.url),
            )
            for (const p of rev.provas) origens.associar(chave(p.url), rev.id)
          } else {
            relatorio.pendentes!++
            contar(
              dominios,
              'pendentes',
              rev.provas.map((p) => p.url),
            )
            const p = rev.provas[0]
            const canal = resultados.find((r) => r.id === p.canal)
            if (canal)
              (canal.pistas ??= []).push(
                pistaPublica(p.url, p.data, 'Rever atualização pendente · ' + p.entidade),
              )
          }
        }
      }
    }
    relatorio.pistas = guardarPistas(
      db,
      resultados,
      (r, p) => {
        // O agregador pode indicar um endereço que a aplicação nunca contactou.
        const indice = r.movimentos?.find(
          (m) => 'operacao' in m && m.operacao === 'indice' && m.estado === 'ok',
        )
        const host = indice?.dominio ?? (URL.canParse(p.fonte) ? new URL(p.fonte).hostname : '')
        const d = dominios.get(host)
        if (d) d.alteracoes.pistas++
      },
      plano,
    )
    if (plano && ronda) {
      // Guardar a última tentativa antes de retirar da fila. A escrita do
      // parecer, do arquivo e do balanço pertence à mesma transação.
      const expiradas = guardarRevisoesGrok(db, ronda.verificacoesGrok)
      let novas = 0
      if (ronda.investigacao?.length) {
        const { pistas, grupos, criadas, ligadas, pendentes, novasLigacoes } = aplicarInvestigacao(db, ronda)
        novas = novasLigacoes
        relatorio.investigacao = { pistas, grupos, rascunhos: criadas.length, ligadas, pendentes }
      }
      relatorio.triagemPistas = concluirPistas(db, plano, ronda.id, expiradas)
      if (novas) relatorio.triagemPistas.ligadas = (relatorio.triagemPistas.ligadas ?? 0) + novas
      if (reabertas) relatorio.triagemPistas.reabertas = reabertas
    }
    const alteracoes = relerAlteracoes(db, seq, resultados, ronda)
    const publicadas = alteracoes.filter((a) => a.acao === 'criada').length
    const atualizadas = alteracoes.length - publicadas
    if (publicadas !== relatorio.publicadas || atualizadas < (relatorio.atualizadas ?? 0))
      throw new Error('Contagem de notícias não confirmada.')
    if (atualizadas) relatorio.atualizadas = atualizadas
    Object.defineProperty(relatorio, 'alteracoes', { value: alteracoes })
    if (relatorio.fontes.every((f) => f.falhou)) delete relatorio.hora
    if (ronda?.marcas) relatorio.logotipos = guardarMarcas(db, ronda.marcas)
    const medicoes = medirFontes(resultados)
    const acessos: NonNullable<Relatorio['acessos']> = {}
    for (const f of resultados) {
      if (!f.id || (!f.indicesDiario && !f.apenasVideos && !f.retomarEm)) continue
      const pausa = f.retomarEm ? new Date(f.retomarEm) : undefined
      acessos[f.id] = {
        indicesDiario: f.indicesDiario,
        apenasVideos: f.apenasVideos,
        retomarApos: pausa && Number.isFinite(pausa.getTime()) ? pausa.toISOString() : undefined,
      }
    }
    db.prepare('INSERT INTO recolhas(relatorio) VALUES(?)').run(
      JSON.stringify({ ...relatorio, medicoes, acessos: Object.keys(acessos).length ? acessos : undefined }),
    )
    db.exec('DELETE FROM recolhas WHERE id NOT IN (SELECT id FROM recolhas ORDER BY id DESC LIMIT 30)')
    return relatorio
  })
}
