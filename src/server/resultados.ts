import { contexto, filtrar } from '../data/registro.ts'

// A página inicial e a pesquisa parcial têm as mesmas regras de visibilidade,
// ordenação e contagem. Uma investigação não entra nas listas de entidades.
export function prepararResultados(locals: App.Locals, params: URLSearchParams) {
  const todas = locals.publicacoes ?? []
  const q = (params.get('q') || '').slice(0, 100)
  const ativas =
    ['ano', 'setor', 'risco', 'dados', 'regiao', 'mes', 'coima', 'estado', 'ordem'].some((k) =>
      params.get(k),
    ) || params.get('repetidas') === '1'
  const grupos = Map.groupBy(todas, (f) => f.entidade)
  const modo = params.get('vista')
  const vista = modo === 'empresas' || modo === 'instituicoes' ? modo : 'brechas'
  const brechas = filtrar(todas, params)
  const emAnalise = vista === 'brechas' ? filtrar(locals.emInvestigacao ?? [], params) : []
  const empresas: typeof brechas = []
  const instituicoes: typeof brechas = []
  const vistas = new Set<string>()
  for (const f of brechas) {
    if (vistas.has(f.entidade)) continue
    vistas.add(f.entidade)
    const tipo = contexto(grupos.get(f.entidade)![0]).tipo
    if (tipo === 'Empresa') empresas.push(f)
    if (tipo === 'Instituição') instituicoes.push(f)
  }
  const modos = [
    { id: 'brechas', label: 'Brechas', lista: brechas },
    { id: 'empresas', label: 'Empresas', lista: empresas },
    { id: 'instituicoes', label: 'Instituições', lista: instituicoes },
  ]
  const { lista: resultado, label: titulo } = modos.find((m) => m.id === vista)!
  const encontrados = resultado.length + emAnalise.length
  locals.log?.registo(!!q || ativas, encontrados)
  return { params, q, vista, ativas, grupos, modos, titulo, resultado, emAnalise, encontrados }
}
