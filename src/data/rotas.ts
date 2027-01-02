import { categorias, dadosParaFiltro } from './categorias.ts'
import { contexto, identificador, riesgos, unica, type Publicacao } from './registro.ts'
export const vistas = ['brechas', 'empresas', 'instituicoes']
const temas = ['ano', 'risco', 'setor', 'dados', 'repetidas']
export const catalogo = (lista: Publicacao[]) => ({
  ano: unica(lista.map((f) => f.data.slice(0, 4))),
  risco: riesgos,
  setor: unica(lista.map((f) => f.setor)),
  dados: unica(lista.flatMap((f) => dadosParaFiltro(f.dados))),
  repetidas: ['1'],
})
const segmento = (k: string, v: string) =>
  k === 'ano' ? v : k === 'repetidas' ? 'repetidas' : k + '-' + identificador(v)
export function caminho(p: URLSearchParams) {
  const params = new URLSearchParams(p)
  const modo = params.get('vista') || 'brechas'
  const partes = [vistas.includes(modo) ? modo : 'brechas']
  params.delete('vista')
  for (const k of temas) {
    const valor = params.get(k)
    if (valor && (k !== 'ano' || /^[0-9]{4}$/.test(valor)) && (k !== 'repetidas' || valor === '1'))
      partes.push(segmento(k, valor))
    params.delete(k)
  }
  return '/' + partes.join('/') + (params.size ? '?' + params : '')
}
export function lerCaminho(url: URL, lista: Publicacao[]) {
  const params = new URLSearchParams(url.search)
  const [modo, ...filtros] = url.pathname.split('/').filter(Boolean)
  if (!modo) return params
  if (!vistas.includes(modo) || filtros.length > temas.length) return
  params.set('vista', modo)
  if (!filtros.length) return params
  const opcoes = catalogo(lista)
  opcoes.dados = unica([...opcoes.dados, ...categorias.map((c) => c.nome)])
  const pares = Object.entries(opcoes).flatMap(([k, valores]) => valores.map((v) => [segmento(k, v), k, v]))
  const vistos = new Set<string>()
  for (const s of filtros) {
    const par = pares.find(([slug]) => slug === s)
    if (!par || vistos.has(par[1])) return
    vistos.add(par[1])
    params.set(par[1], par[2])
  }
  return params
}
export function rotasTematicas(lista: Publicacao[]) {
  // A primeira ficha de cada entidade dentro de um tema determina a vista,
  // tal como no registo. Uma só passagem evita pesquisar de novo por URL.
  const rotas = new Set<string>()
  const grupos = Map.groupBy(lista, (f) => f.entidade)
  for (const fichas of grupos.values()) {
    const vistos = new Set<string>()
    for (const f of fichas) {
      const vista = contexto(f).tipo === 'Instituição' ? 'instituicoes' : 'empresas'
      const partes = [
        '',
        segmento('ano', f.data.slice(0, 4)),
        segmento('risco', f.risco),
        segmento('setor', f.setor),
        ...dadosParaFiltro(f.dados).map((d) => segmento('dados', d)),
      ]
      if (fichas.length > 1) partes.push('repetidas')
      for (const parte of partes) {
        if (vistos.has(parte)) continue
        vistos.add(parte)
        const sufixo = parte ? '/' + parte : ''
        rotas.add('/brechas' + sufixo)
        rotas.add('/' + vista + sufixo)
      }
    }
  }
  return [...rotas].sort()
}
