import { normalizar } from '../data/busqueda.ts'
import { casoThreat, publicacaoX } from './referencias-pistas.ts'
import type { Resultado } from './fontes.ts'
import { consultar, FalhaResposta, semPedido } from './ligacoes.ts'
import type { pesquisaGrok, RevisaoGrok } from './revisao-grok.ts'

type EstadoX = 'disponivel' | 'indisponivel' | 'adiada'
export type CoberturaPista = {
  x?: EstadoX
  dailyDarkWeb?: boolean
  threat?: string
  rss?: 'indisponivel' | 'consultado'
}
type Pesquisa = NonNullable<ReturnType<typeof pesquisaGrok>>
export const consultaX = 'https://publish.x.com/oembed'
export const indiceThreat = 'https://threat.pt/feed/pt/portugal.xml'

// Consulta de um ID público. Não enviamos o título, a organização, a conta
// ou os termos privados. Nem o HTML nem links do post seguem para o leitor.
export async function verificarX(url: string, r: Resultado, limite: AbortSignal) {
  const estado = publicacaoX(url)
  if (!estado) throw Error('É necessário um endereço de publicação do X.')
  const parametros = new URLSearchParams({ url: estado, omit_script: '1', hide_thread: '1', dnt: 'true' })
  const resultado: CoberturaPista = { x: 'indisponivel' }
  await consultar(
    r,
    'artigo',
    {
      url: consultaX + '?' + parametros,
      max: 64000,
      signal: AbortSignal.any([limite, AbortSignal.timeout(3500)]),
    },
    (corpo) => {
      if (!corpo) throw new FalhaResposta('formato')
      const p = JSON.parse(corpo.texto)
      if (
        typeof p?.url !== 'string' ||
        publicacaoX(p.url) !== estado ||
        !['Twitter', 'X'].includes(p.provider_name) ||
        p.type !== 'rich' ||
        typeof p.html !== 'string' ||
        !p.html.trim()
      )
        throw new FalhaResposta('formato')
      resultado.x = 'disponivel'
      if (
        typeof p.author_url === 'string' &&
        /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/DailyDarkWeb\/?$/i.test(p.author_url)
      )
        resultado.dailyDarkWeb = true
      r.lidas++
    },
  )
  return resultado
}

const termos = (s: string) =>
  normalizar(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bccdr (?:do )?centro\b/g, 'ccdrc')
    .trim()
function noIndice(s: { data: string; entidade?: string; titulo: string }, urls: string[], r: Resultado) {
  const diretas = new Set(urls.map(casoThreat).filter(Boolean))
  const nome = termos(s.entidade ?? '')
    .replace(/\b(?:s a|lda|sa|portugal|sgps|unipessoal)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const itens = r.pistas ?? []
  const iguais = itens.filter((p) => diretas.has(p.fonte))
  if (iguais.length) return iguais[0].fonte
  if (nome.length < 4 || /^(?:banco|seguros|hospital|grupo|empresa|dados|clientes|entidade)$/.test(nome))
    return
  const provaveis = itens.filter(
    (p) =>
      Math.abs(Date.parse(s.data) - Date.parse(p.data)) <= 3 * 86400000 &&
      (
        ' ' +
        termos(p.titulo)
          .replace(/\b(?:s a|lda|sa|portugal|sgps|unipessoal)\b/g, ' ')
          .replace(/\s+/g, ' ') +
        ' '
      ).includes(' ' + nome + ' '),
  )
  if (provaveis.length === 1) return provaveis[0].fonte
}

// Contexto de pesquisa, separado das provas. O THREAT.PT pode citar
// precisamente o mesmo post. A disponibilidade também não valida o relato.
export async function complementarGrok(
  grok: Pesquisa,
  revisoes: RevisaoGrok[],
  resultados: Resultado[],
  agora: number,
  limite: AbortSignal,
  pausa: (host: string) => boolean,
  medir: (r: Resultado) => void,
) {
  const rss = resultados.find((r) => r.id === 'F67')
  const mapa = new Map(revisoes.map((r) => [r.id, r]))
  const destinos = new Map<string, CoberturaPista[]>()
  for (const [url, s] of grok.sinais) {
    const v = mapa.get(s.id)
    if (!v) continue
    const urls = [url, ...(grok.adicionais.get(url) ?? [])]
    const c: CoberturaPista = {}
    if (rss) {
      c.rss = rss.falhou ? 'indisponivel' : 'consultado'
      if (!rss.falhou) c.threat = noIndice(s, urls, rss)
    }
    const post = urls.map(publicacaoX).find(Boolean)
    if (post) {
      c.x = 'adiada'
      if (!destinos.has(post)) destinos.set(post, [])
      destinos.get(post)!.push(c)
    }
    if (c.rss || post) v.cobertura = c
  }
  if (!destinos.size) return
  const r: Resultado = {
    id: 'F58',
    nome: 'X · publicações sinalizadas',
    falhou: false,
    lidas: 0,
    selecionadas: [],
  }
  const posts = [...destinos.keys()].sort()
  const inicio = (Math.floor(agora / 7200000) * 8) % posts.length
  const janela = AbortSignal.any([limite, AbortSignal.timeout(10000)])
  for (let i = 0; i < posts.length; i++) {
    const url = posts[(inicio + i) % posts.length]
    if (i >= 8 || janela.aborted || pausa('publish.x.com')) {
      semPedido(r, consultaX, 'adiada')
      continue
    }
    const dados = await verificarX(url, r, janela)
    medir(r)
    for (const c of destinos.get(url)!) Object.assign(c, dados)
  }
  resultados.push(r)
}
