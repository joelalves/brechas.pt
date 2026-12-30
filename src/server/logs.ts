import { randomUUID } from 'node:crypto'
import { canais, type Resultado } from './fontes.ts'
import type { Relatorio } from './recolha.ts'

type Nivel = 'info' | 'warning' | 'error'
type Fase = 'acesso' | 'leitura' | 'aplicacao' | 'fontes' | 'integracao' | 'escrita'
const decisoes = ['guardar', 'rever', 'aprovar', 'rejeitar', 'publicar', 'validar', 'corrigir', 'retirar']
const canal = ['ativar', 'desativar', 'apagar']

// A rota vem de routePattern do Astro. Nunca usar o URL ou o caminho introduzido pelo visitante.
function eventoDaRota(rota: string, metodo: string) {
  if (rota === '/api/recolher') return 'recolha.acesso'
  if (rota === '/api/aviso') return 'aviso'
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

// Uma instância por pedido, mesmo quando várias invocações partilham a função da Vercel.
export class LogPedido {
  readonly id = randomUUID()
  private inicio = performance.now()
  private contexto: { pedido: string; rota: string; metodo: string }
  private evento: string
  private etapa: Fase = 'acesso'
  private acao?: string
  private resultados?: number
  private ficheiro?: string
  private iniciativa?: 'manual' | 'diaria' | 'horaria'
  private fontes?: {
    total: number
    lidas: number
    selecionadas: number
    falhas: { nome: string; motivo: string; id?: string }[]
    incompletas?: { id?: string; artigos: number }[]
  }
  private balanco?: Pick<
    Relatorio,
    'publicadas' | 'repetidas' | 'historicas' | 'iniciais' | 'pistas' | 'atualizadas' | 'pendentes'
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

  editorial(acao: string | null) {
    if (this.contexto.rota === '/admin/[id]') {
      this.evento = 'editorial'
      this.acao = decisoes.find((x) => x === acao) ?? 'invalida'
    } else if (this.contexto.rota === '/admin/avisos') {
      this.evento = 'admin.avisos'
      this.acao = canal.find((x) => x === acao) ?? 'invalida'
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

  iniciarRecolha(iniciativa: 'manual' | 'diaria' | 'horaria') {
    this.iniciativa = iniciativa
    this.evento = 'recolha'
    this.etapa = 'fontes'
    emitir('info', { evento: 'recolha.inicio', ...this.contexto, iniciativa })
  }

  contarFontes(lista: Resultado[]) {
    const falhas = lista
      .filter((f) => f.falhou)
      .map((f) => ({
        id: f.id,
        nome: canais.find((c) => c.nome === f.nome)?.nome ?? 'outra',
        motivo: f.falha ?? 'indisponivel',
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

  integracao({ publicadas, repetidas, historicas, iniciais, pistas, atualizadas, pendentes }: Relatorio) {
    this.balanco = { publicadas, repetidas, historicas, iniciais, pistas, atualizadas, pendentes }
  }

  concluir(status: number) {
    const falhas = this.fontes?.falhas.length ?? 0
    const todas = falhas > 0 && falhas === this.fontes?.total
    const nivel =
      status >= 500 || todas
        ? 'error'
        : status >= 400 || falhas || this.fontes?.incompletas?.length
          ? 'warning'
          : 'info'
    emitir(nivel, {
      evento: this.evento,
      ...this.contexto,
      status,
      duracao_ms: Math.round(performance.now() - this.inicio),
      fase: status >= 400 ? this.etapa : todas ? 'fontes' : undefined,
      ficheiro: this.ficheiro,
      acao: this.acao,
      resultados: this.resultados,
      iniciativa: this.iniciativa,
      fontes: this.fontes,
      // Uma tentativa de escrita rejeitada nunca conta como publicação.
      ...(status < 400 || this.etapa === 'fontes' ? this.balanco : undefined),
    })
  }
}
