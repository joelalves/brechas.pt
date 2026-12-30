import { categorias, dadosParaFiltro } from './categorias.ts'
import { identificador, riesgos, unica, type Publicacao } from './registro.ts'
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
  return [
    ...vistas,
    ...Object.entries(catalogo(lista)).flatMap(([k, vs]) => vs.map((v) => 'brechas/' + segmento(k, v))),
  ].map((s) => '/' + s)
}
