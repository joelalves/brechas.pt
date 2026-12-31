import { normalizar } from '../data/busqueda.ts'

type Declaracao = {
  rank: string
  qualifiers?: { P582?: unknown }
  mainsnak?: { datavalue?: { value: string | { id: string } } }
}
type Item = {
  labels?: Record<string, { value: string }>
  claims?: Record<string, Declaracao[]>
}
type Resposta = {
  error?: unknown
  errors?: unknown
  search?: { id: string; label?: string }[]
  entities?: Record<string, Item>
  query?: { pages?: { imageinfo?: { thumburl?: string }[] }[] }
}

// P582 indica o fim da validade. Não escolher arbitrariamente entre símbolos concorrentes.
function atuais(item: Item, propriedade: string) {
  const todas = (item.claims?.[propriedade] ?? []).filter(
    (d) => ['preferred', 'normal'].includes(d.rank) && !d.qualifiers?.P582,
  )
  const preferidas = todas.filter((d) => d.rank === 'preferred')
  return (preferidas.length ? preferidas : todas).map((d) => d.mainsnak?.datavalue?.value)
}

export async function marcaWikidata(nome: string, ler: (url: string) => Promise<unknown>) {
  async function consultar(parametros: Record<string, string>) {
    const host = parametros.action === 'query' ? 'commons.wikimedia.org' : 'www.wikidata.org'
    const pesquisa = new URLSearchParams({ format: 'json', formatversion: '2', ...parametros })
    const r = (await ler('https://' + host + '/w/api.php?' + pesquisa)) as Resposta
    if (!r || r.error || r.errors) throw Error('Erro do catálogo de marcas')
    return r
  }

  const chave = normalizar(nome).replace(/\s+/g, ' ')
  if (!chave || chave.length > 150) return
  const coincide = (s?: string) => typeof s === 'string' && normalizar(s).replace(/\s+/g, ' ') === chave
  const { search } = await consultar({
    action: 'wbsearchentities',
    search: nome,
    language: 'pt',
    uselang: 'pt',
    type: 'item',
    limit: '5',
  })
  const iguais = search?.filter((s) => coincide(s.label))
  if (iguais?.length !== 1 || !/^Q[1-9]\d*$/.test(iguais[0].id)) return
  const ids = iguais[0].id
  const { entities } = await consultar({
    action: 'wbgetentities',
    ids,
    props: 'labels|claims',
    languages: 'pt|en',
  })
  const item = entities?.[ids]
  if (!item || !Object.values(item.labels ?? {}).some((l) => coincide(l.value))) return
  const paises = [...atuais(item, 'P17'), ...atuais(item, 'P495')]
  if (!paises.length || !paises.every((p) => p && typeof p === 'object' && p.id === 'Q45')) return
  const marcas = atuais(item, 'P154')
  const ficheiro = marcas[0]
  if (
    marcas.length !== 1 ||
    typeof ficheiro !== 'string' ||
    !/^[^|/\\?#:\x00-\x1f]{1,240}\.(svg|png|jpe?g|webp)$/i.test(ficheiro)
  )
    return
  const { query } = await consultar({
    action: 'query',
    titles: 'File:' + ficheiro,
    prop: 'imageinfo',
    iiprop: 'url',
    iiurlwidth: '120',
  })
  const url = query?.pages?.[0]?.imageinfo?.[0]?.thumburl
  if (
    typeof url !== 'string' ||
    !/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/[a-f0-9]\/[a-f0-9]{2}\/[^/\\?#]+\/\d+px-[^/\\?#]+\.(?:png|jpe?g|webp)$/i.test(
      url,
    )
  )
    return
  if (/%(?:2f|5c|2e|25)|[\x00-\x20]/i.test(url)) return
  const imagem = new URL(url)
  if (imagem.pathname.split('/')[6] !== encodeURIComponent(ficheiro.replaceAll(' ', '_'))) return
  return imagem.href
}
