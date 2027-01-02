import { contexto, filtrar, identificador, ordenar, selecionar } from '../data/registro.ts'
import { caminho } from '../data/rotas.ts'

// A página inicial e a pesquisa parcial têm as mesmas regras de visibilidade,
// ordenação e contagem. Uma investigação não entra nas listas de entidades.
export function prepararResultados(locals: App.Locals, params: URLSearchParams) {
  const todas = locals.publicacoes ?? []
  const q = (params.get('q') || '').slice(0, 100)
  const ativas =
    ['ano', 'setor', 'risco', 'dados', 'regiao', 'mes', 'coima', 'estado', 'ordem'].some((k) =>
      params.get(k),
    ) || params.get('repetidas') === '1'
  const modo = params.get('vista')
  const vista = modo === 'empresas' || modo === 'instituicoes' ? modo : 'brechas'
  const selecionadas = selecionar(todas, params)
  const grupos = Map.groupBy(selecionadas, (f) => f.entidade)
  const brechas = ordenar(selecionadas, params)
  const emAnalise = vista === 'brechas' ? filtrar(locals.emInvestigacao ?? [], params) : []
  const empresas: typeof brechas = []
  const instituicoes: typeof brechas = []
  for (const [f] of grupos.values()) {
    const tipo = contexto(f).tipo
    if (tipo === 'Empresa') empresas.push(f)
    if (tipo === 'Instituição') instituicoes.push(f)
  }
  const modos = [
    { id: 'brechas', label: 'Brechas', lista: brechas },
    { id: 'empresas', label: 'Empresas', lista: ordenar(empresas, params) },
    { id: 'instituicoes', label: 'Instituições', lista: ordenar(instituicoes, params) },
  ]
  const { lista: resultado, label: titulo } = modos.find((m) => m.id === vista)!
  const encontrados = resultado.length + emAnalise.length
  locals.log?.registo(!!q || ativas, encontrados)
  const nomes = q && !resultado.length ? [...new Set(todas.map((f) => f.entidade))] : []
  const paginas = Math.max(1, Math.ceil(resultado.length / 15))
  const atual = Math.min(paginas, Math.max(1, parseInt(params.get('pagina') || '1') || 1))
  const linhas = resultado.slice((atual - 1) * 15, atual * 15)
  // Sem JavaScript o formulário também envia os campos não preenchidos.
  const preenchidos = new URLSearchParams([...params].filter(([, valor]) => valor !== ''))
  const rota = caminho(preenchidos)
  // Não incluir texto livre, filtros inválidos ou resultados de pesquisa nos metadados.
  const indexar = !rota.includes('?') && !!resultado.length
  const inicio = vista === 'brechas' && !ativas && !preenchidos.get('vista')
  const colecao = {
    indexar,
    rota: inicio ? '/' : indexar ? rota : '/' + vista,
    titulo: inicio
      ? 'Registo de fugas de dados em Portugal'
      : [
          titulo,
          ...(indexar ? ['ano', 'setor', 'dados', 'risco'].map((k) => params.get(k)) : []),
          indexar && params.get('repetidas') === '1' ? 'Vários incidentes' : '',
          'Portugal',
        ]
          .filter(Boolean)
          .join(' · '),
    itens: indexar
      ? linhas.map((f) =>
          vista === 'brechas' ? '/brecha/' + f.id : '/entidade/' + identificador(f.entidade),
        )
      : [],
  }
  return {
    params,
    q,
    vista,
    ativas,
    grupos,
    modos,
    titulo,
    resultado,
    emAnalise,
    encontrados,
    nomes,
    paginas,
    atual,
    linhas,
    colecao,
  }
}
