import { randomUUID } from 'node:crypto'
import type { Medidas } from './grok-diario.ts'
import type { Resultado } from './fontes.ts'
import catalogo from '../../docs/brechas-pt-fontes.json' with { type: 'json' }
import { fonteConsultada, porDominio, type Dominio } from './ligacoes.ts'
import { capacidadeBlob } from './limite-blob.ts'
import type { Relatorio } from './recolha.ts'

type Motivo = 'pausa' | 'fora_do_horario' | 'ja_concluida' | 'em_curso'
type Nivel = 'info' | 'warning' | 'error'
type Fase = 'acesso' | 'leitura' | 'aplicacao' | 'fontes' | 'integracao' | 'escrita'
const decisoes = [
  'guardar',
  'rever',
  'aprovar',
  'rejeitar',
  'publicar',
  'validar',
  'corrigir',
  'acompanhar',
  'retirar',
]
const canal = ['ativar', 'desativar', 'apagar']
const nomes = new Map(catalogo.fontes.map((f) => [f.id, f.nome]))
nomes.set('entidade', 'Comunicados das entidades')

// A rota vem de routePattern do Astro. Nunca usar o URL ou o caminho introduzido pelo visitante.
function eventoDaRota(rota: string, metodo: string) {
  if (rota === '/api/recolher') return 'recolha.acesso'
  if (rota === '/api/aviso') return 'aviso'
  if (rota === '/mcp/grok') return 'mcp.grok'
  if (rota === '/mcp') return 'mcp'
  if (rota === '/rss.xml') return 'rss'
  if (rota.startsWith('/brecha/')) return 'noticia'
  if (rota.startsWith('/dados/')) return 'exportacao'
  if (rota === '/admin/entrar' && metodo === 'POST') return 'admin.entrar'
  if (rota === '/admin/sair' && metodo === 'POST') return 'admin.sair'
  if (rota.startsWith('/admin')) return 'admin'
  return 'pagina'
}

function emitir(nivel: Nivel, dados: object) {
  try {
    const linha = JSON.stringify({ app: 'brechas.pt', nivel, ...dados })
    if (nivel === 'error') console.error(linha)
    else if (nivel === 'warning') console.warn(linha)
    else console.log(linha)
  } catch {
    // Uma falha na saída de diagnóstico não deve alterar o resultado de uma operação.
  }
}

// Não enviar títulos, endereços ou outros dados de pistas privadas para a Vercel.
function contagensPistas(triagem: Relatorio['triagemPistas']) {
  if (!triagem) return
  const { analisadas, arquivadas, pendentes, associadas, semNovidade, irrelevantes } = triagem
  const totais = {
    analisadas,
    arquivadas,
    pendentes,
    associadas,
    semNovidade,
    irrelevantes,
    ...(triagem.semEvidencia !== undefined && { semEvidencia: triagem.semEvidencia }),
    ...(triagem.ligadas !== undefined && { ligadas: triagem.ligadas }),
    ...(triagem.prazoGrok !== undefined && { prazoGrok: triagem.prazoGrok }),
    ...(triagem.reabertas !== undefined && { reabertas: triagem.reabertas }),
  }
  const valido = (n: number) => Number.isSafeInteger(n) && n >= 0
  if (!Object.values(totais).every(valido)) return
  if (!triagem.motivos) return totais
  const { revisao_editorial, aguarda_confirmacao, fonte_indisponivel, adiada } = triagem.motivos
  const motivos = { revisao_editorial, aguarda_confirmacao, fonte_indisponivel, adiada }
  const valores = Object.values(motivos)
  if (!valores.every(valido) || valores.reduce((n, v) => n + v, 0) !== pendentes) return totais
  return { ...totais, motivos }
}

function metricasBlob() {
  return {
    tamanho_bytes: 0,
    recusado_bytes: undefined as number | undefined,
    get_200: 0,
    cache_304: 0,
    escrita_304: 0,
    partilhadas: 0,
    gravacoes: 0,
    bytes_lidos: 0,
    bytes_escritos: 0,
  }
}

// Uma instância por pedido, mesmo quando várias invocações partilham a função da Vercel.
export class LogPedido {
  readonly id = randomUUID()
  private inicio = performance.now()
  private instante = new Date().toISOString()
  private terminado = false
  private ignorada?: Motivo
  private artigos = 0
  private alteracoes?: Relatorio['alteracoes']
  private ia?: Relatorio['ia']
  private contexto: { pedido: string; rota: string; metodo: string }
  private evento: string
  private etapa: Fase = 'acesso'
  private acao?: string
  private resultados?: number
  private investigacao?: Relatorio['investigacao']
  private privados?: Relatorio['rascunhosPrivados']
  private verificacaoGrok?: { pesquisadas: number; comEvidencia: number; porRever: number }
  private consultaGrok?: Pick<Dominio, 'dominio' | 'pedidos' | 'adiados' | 'http' | 'motivos'>[]
  private grok?: Medidas
  private armazenamento?: ReturnType<typeof metricasBlob>
  private ficheiro?: string
  private iniciativa?: 'manual' | 'diaria' | 'horaria'
  private dominios?: Dominio[]
  private fontes?: {
    total: number
    lidas: number
    selecionadas: number
    falhas: { nome: string; motivo: string; id?: string }[]
    incompletas?: { id?: string; artigos: number }[]
  }
  private balanco?: Pick<
    Relatorio,
    | 'publicadas'
    | 'repetidas'
    | 'historicas'
    | 'iniciais'
    | 'pistas'
    | 'atualizadas'
    | 'pendentes'
    | 'triagemPistas'
    | 'logotipos'
  >

  constructor(rota: string, metodo: string) {
    this.contexto = {
      pedido: this.id,
      rota,
      metodo: ['GET', 'HEAD', 'POST', 'OPTIONS'].includes(metodo) ? metodo : 'OUTRO',
    }
    this.evento = eventoDaRota(rota, metodo)
  }

  fase(etapa: Fase) {
    this.etapa = etapa
  }

  // Tamanho da última versão observada. Uma revalidação ou partilha não transfere o corpo.
  blob(operacao: 'leitura' | 'cache' | 'validacao' | 'partilha' | 'gravacao' | 'limite', tamanho: number) {
    if (!Number.isSafeInteger(tamanho) || tamanho <= 0) return
    const m = (this.armazenamento ??= metricasBlob())
    if (operacao === 'limite') {
      m.recusado_bytes = tamanho
      return
    }
    m.tamanho_bytes = tamanho
    if (operacao === 'leitura') {
      m.get_200++
      m.bytes_lidos += tamanho
    } else if (operacao === 'gravacao') {
      m.gravacoes++
      m.bytes_escritos += tamanho
    } else if (operacao === 'cache') m.cache_304++
    else if (operacao === 'validacao') m.escrita_304++
    else if (operacao === 'partilha') m.partilhadas++
  }

  editorial(acao: string | null) {
    if (this.contexto.rota === '/admin/[id]') {
      this.evento = 'editorial'
      this.acao = decisoes.find((x) => x === acao) ?? 'invalida'
    } else if (this.contexto.rota === '/admin/avisos') {
      this.evento = 'admin.avisos'
      this.acao = canal.find((x) => x === acao) ?? 'invalida'
    }
  }

  rececaoGrok({ estado, recebidas, inseridas, repetidas, relidas }: Medidas) {
    this.grok = { estado, recebidas, inseridas, repetidas, relidas }
  }

  pistasGrok(estado: 'indisponivel' | 'concluida' | 'parcial', recebidas = 0, inseridas = 0, repetidas = 0) {
    this.grok = { estado, recebidas, inseridas, repetidas }
  }

  fontesGrok(resultados: Resultado[], referencias: Iterable<string>) {
    const dominios = new Set(Array.from(referencias, (url) => new URL(url).hostname))
    dominios.add('publish.x.com')
    dominios.add('threat.pt')
    this.consultaGrok = [...porDominio(resultados).values()]
      .filter((d) => dominios.has(d.dominio))
      .slice(0, 20)
      .map(({ dominio, pedidos, adiados, http, motivos }) => ({ dominio, pedidos, adiados, http, motivos }))
  }

  investigar({
    pistas,
    grupos,
    criadas,
    ligadas,
    pendentes,
  }: {
    pistas: number
    grupos: number
    criadas: unknown[]
    ligadas: number
    pendentes: number
  }) {
    this.evento = 'pistas.investigacao'
    this.investigacao = { pistas, grupos, rascunhos: criadas.length, ligadas, pendentes }
  }

  rascunhosTratados({
    analisados,
    alterados,
    completos,
    conflitos,
    canais,
    falhas,
  }: NonNullable<Relatorio['rascunhosPrivados']>) {
    this.evento = 'rascunhos.investigacao'
    this.privados = { analisados, alterados, completos, conflitos, canais, falhas }
  }

  reverGrok(estados: string[]) {
    const comEvidencia = estados.filter((e) => e === 'cruzada' || e === 'oficial').length
    this.verificacaoGrok = {
      pesquisadas: estados.length,
      comEvidencia,
      porRever: estados.length - comEvidencia,
    }
  }

  registo(pesquisa: boolean, resultados: number) {
    this.evento = pesquisa ? 'pesquisa' : 'registo'
    this.resultados = resultados
  }

  exportacao(ficheiro: string, resultados: number) {
    // Chamado apenas após validar o nome do ficheiro no endpoint.
    this.ficheiro = ficheiro
    this.resultados = resultados
  }

  prepararRecolha(iniciativa: 'manual' | 'diaria' | 'horaria') {
    this.iniciativa = iniciativa
    this.evento = 'recolha'
  }

  ignorarRecolha(motivo: Motivo) {
    this.iniciativa ??= this.contexto.rota === '/api/recolher' ? 'horaria' : 'manual'
    this.ignorada = motivo
    this.evento = 'recolha.acesso'
  }

  iniciarRecolha(iniciativa: 'manual' | 'diaria' | 'horaria') {
    this.prepararRecolha(iniciativa)
    this.etapa = 'fontes'
    emitir('info', { evento: 'recolha.inicio', ...this.contexto, iniciativa, inicio: this.instante })
  }

  contarFontes(resultados: Resultado[]) {
    this.artigos = 0
    this.dominios = [...porDominio(resultados).values()]
    for (const f of resultados) {
      for (const m of f.movimentos ?? []) {
        if (!('operacao' in m)) continue
        if (m.operacao !== 'indice' && m.estado === 'ok') this.artigos++
        // O método e o estado referem-se ao servidor externo. O pedido de origem é comum à ronda.
        emitir(m.estado === 'falha' ? 'warning' : 'info', {
          evento: 'recolha.ligacao',
          inicio: m.inicio,
          pedido: this.id,
          iniciativa: this.iniciativa,
          fonte: f.id,
          dominio: m.dominio,
          metodo: 'GET',
          operacao: m.operacao,
          estado: m.estado,
          status: m.status,
          entradas: m.operacao === 'indice' && m.estado === 'ok' ? (m.entradas ?? f.lidas) : undefined,
          aguardar_ms: m.aguardarMs,
          resposta_ms: m.resposta_ms,
          duracao_ms: m.duracao_ms,
          motivo: m.motivo,
        })
      }
    }
    const lista = resultados.filter(fonteConsultada)
    const falhas = lista
      .filter((f) => f.falhou)
      .map((f) => ({
        id: f.id,
        nome: nomes.get(f.id ?? '') ?? 'outra',
        motivo: f.falha ?? 'indisponivel',
        ...(f.retomarEm && Number.isFinite(new Date(f.retomarEm).getTime())
          ? { retomar_apos: new Date(f.retomarEm).toISOString() }
          : {}),
        ...(f.indicesDiario ? { cobertura: 'sumarios_tc', indices_diario: f.indicesDiario } : {}),
        ...(f.apenasVideos ? { cobertura: 'apenas_videos' } : {}),
      }))
    this.fontes = {
      total: lista.length,
      lidas: lista.reduce((n, f) => n + f.lidas, 0),
      selecionadas: lista.reduce((n, f) => n + f.selecionadas.length, 0),
      falhas,
      incompletas: lista.some((f) => f.incompletas)
        ? lista.filter((f) => f.incompletas).map((f) => ({ id: f.id, artigos: f.incompletas! }))
        : undefined,
    }
  }

  integracao({
    investigacao,
    rascunhosPrivados,
    publicadas,
    repetidas,
    historicas,
    iniciais,
    pistas,
    triagemPistas,
    logotipos,
    atualizadas,
    pendentes,
    dominios,
    alteracoes,
    ia,
  }: Relatorio) {
    if (rascunhosPrivados) {
      const { analisados, alterados, completos, conflitos, canais, falhas } = rascunhosPrivados
      this.privados = { analisados, alterados, completos, conflitos, canais, falhas }
    }
    if (investigacao) {
      const { pistas, grupos, rascunhos, ligadas, pendentes } = investigacao
      this.investigacao = { pistas, grupos, rascunhos, ligadas, pendentes }
    }
    this.alteracoes = alteracoes
    this.ia = ia
    if (dominios) this.dominios = dominios
    this.balanco = {
      publicadas,
      repetidas,
      historicas,
      iniciais,
      pistas,
      atualizadas,
      pendentes,
      triagemPistas: contagensPistas(triagemPistas),
      logotipos,
    }
  }

  private resumo(gravada: boolean, todas: boolean, parcial: boolean, status: number) {
    if (!this.iniciativa) return
    const tempos = { inicio: this.instante, fim: new Date().toISOString() }
    if (this.ignorada)
      return {
        ...tempos,
        estado: this.ignorada,
        motivo: this.ignorada,
        gravacao: 'nao_aplicavel',
        criou_noticias: false,
        alterou_noticias: false,
        ignoradas: 0,
        decisoes: { criadas: 0, atualizadas: 0, repetidas: 0, pendentes: 0, pistas: 0 },
      }
    const comum = { ...tempos, artigos: this.artigos, ia: this.ia }
    if (!gravada || !this.balanco)
      return {
        ...comum,
        estado: status === 409 ? 'conflito' : 'erro',
        gravacao: 'nao_confirmada',
        motivo:
          status === 409 ? 'conflito' : this.etapa === 'escrita' ? 'erro_gravacao' : 'erro_' + this.etapa,
        mensagem: 'Não foi possível confirmar a gravação da recolha.',
      }
    const { publicadas, atualizadas = 0, repetidas, pendentes = 0, pistas = 0 } = this.balanco
    const mudou = publicadas > 0 || atualizadas > 0
    // O estado descreve a cobertura. O motivo explica a ausência de mudanças editoriais.
    const semAlteracoes = () => {
      if (todas) return ['falha_fontes', 'Nenhuma fonte disponível.']
      if (pendentes || this.ia?.pendentes || this.balanco?.triagemPistas?.pendentes)
        return ['pendentes', 'Há referências por analisar ou validar.']
      if (parcial) return ['cobertura_parcial', 'A cobertura foi parcial.']
      if (pistas) return ['novas_pistas', 'Foram guardadas pistas para acompanhamento.']
      if (repetidas) return ['repetidas', 'Foram encontradas referências repetidas.']
      return ['sem_novidades', 'Não foram identificadas novidades relevantes.']
    }
    const [motivo, explicacao] = mudou ? [] : semAlteracoes()
    const mensagem = mudou
      ? 'Notícias criadas: ' + publicadas + '. Notícias atualizadas: ' + atualizadas + '.'
      : explicacao + ' Nenhuma notícia criada ou atualizada.'
    return {
      ...comum,
      estado: todas ? 'falha_fontes' : parcial ? 'parcial' : 'concluida',
      gravacao: 'confirmada',
      criou_noticias: publicadas > 0,
      alterou_noticias: atualizadas > 0,
      mensagem,
      motivo,
      ignoradas: repetidas,
      decisoes: { criadas: publicadas, atualizadas, repetidas, pendentes, pistas },
    }
  }

  concluir(status: number) {
    if (this.terminado) return
    this.terminado = true
    const falhas = this.fontes?.falhas.length ?? 0
    const todas = falhas > 0 && falhas === this.fontes?.total
    const parcial = !!(
      falhas ||
      this.fontes?.incompletas?.length ||
      this.balanco?.pendentes ||
      this.ia?.falhas ||
      this.ia?.pendentes ||
      (this.ia && !['sem_novidades', 'concluida'].includes(this.ia.estado))
    )
    const m = this.armazenamento
    const capacidade = m && capacidadeBlob(m.recusado_bytes ?? m.tamanho_bytes)
    // Um aviso na operação de escrita ou recolha, sem gerar alertas a cada visita pública.
    const aviso = capacidade?.alerta && (this.iniciativa || m?.gravacoes || m?.recusado_bytes)
    const nivel = status >= 500 || todas ? 'error' : status >= 400 || parcial || aviso ? 'warning' : 'info'
    // A recolha só comunica o balanço depois de reler a versão gravada.
    const gravada = !!this.balanco && (status < 400 || (status === 503 && todas && this.etapa === 'fontes'))
    if (gravada) {
      for (const { id, ...alteracao } of this.alteracoes ?? []) {
        emitir('info', {
          evento: 'recolha.noticia',
          pedido: this.id,
          iniciativa: this.iniciativa,
          gravacao: 'confirmada',
          id: alteracao.entidade && /^[a-z0-9-]{1,72}$/.test(id) ? id : undefined,
          ...alteracao,
        })
      }
    }
    for (const { alteracoes, ...d } of this.dominios ?? []) {
      emitir(d.falhas || !gravada ? 'warning' : 'info', {
        evento: 'recolha.dominio',
        pedido: this.id,
        iniciativa: this.iniciativa,
        ...d,
        gravacao: gravada ? 'confirmada' : 'nao_confirmada',
        ...(gravada ? alteracoes : {}),
      })
    }
    emitir(nivel, {
      evento: this.evento,
      ...this.contexto,
      status,
      duracao_ms: Math.round(performance.now() - this.inicio),
      fase: status >= 400 ? this.etapa : todas ? 'fontes' : undefined,
      ficheiro: this.ficheiro,
      acao: this.acao,
      resultados: this.resultados,
      grok: this.grok,
      consultaGrok: status < 400 ? this.consultaGrok : undefined,
      verificacaoGrok: status < 400 ? this.verificacaoGrok : undefined,
      investigacao: status < 400 ? this.investigacao : undefined,
      rascunhos: status < 400 ? this.privados : undefined,
      blob: m && { ...m, ...capacidade },
      iniciativa: this.iniciativa,
      fontes: this.fontes,
      ligacoes: this.dominios?.reduce(
        (acc, d) => ({
          dominios: acc.dominios + Number(d.pedidos > 0),
          pedidos: acc.pedidos + d.pedidos,
          falhas: acc.falhas + d.falhas,
          cache: acc.cache + d.cache,
          adiados: acc.adiados + d.adiados,
        }),
        { dominios: 0, pedidos: 0, falhas: 0, cache: 0, adiados: 0 },
      ),
      // Uma tentativa de escrita rejeitada nunca conta como publicação.
      ...(gravada ? this.balanco : undefined),
      ...this.resumo(gravada, todas, parcial, status),
    })
  }
}
