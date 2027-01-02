import { casoThreat } from './referencias-pistas.ts'
import { pesquisarRascunhos, type Alvo } from './pesquisa-rascunhos.ts'
import { pesquisaPistas } from './pesquisa-pistas.ts'
import { complementarGrok } from './cobertura-pistas.ts'
import { parse, walkSync, type Node } from 'ultrahtml'
import { decodeHTML } from 'entities'
import catalogo from '../../docs/brechas-pt-fontes.json' with { type: 'json' }
import { fonteHoraria } from '../data/pesquisa.ts'
import { normalizar } from '../data/busqueda.ts'
import { identificador } from '../data/registro.ts'
import { reservasValidas, consultarReservasTC, repetirIndiceCNCS } from './alternativas-indices.ts'
import { arquivoRSS, artigoRSS } from './rss-editorial.ts'
import { paragrafoSeguimento } from './seguimentos.ts'
import { consultar, FalhaResposta, semPedido } from './ligacoes.ts'
import { analisar, canais, lerXml, type Resultado } from './fontes.ts'
import { assunto, cruzar, pistaPublica, prova, resumo, semEvidencia, type Prova } from './provas.ts'
import { avaliar, confirmarCampos, type Candidato } from './inteligencia.ts'
import { idPublica, type MotivoPendente, type PistaPendente, type PlanoPistas } from './pistas.ts'
import type { pesquisaGrok } from './revisao-grok.ts'
import type { Registo } from './editorial.ts'

export type Fonte = Omit<(typeof catalogo.fontes)[number], 'indice' | 'indicesReserva' | 'videos'> & {
  indice?: string
  videos?: string
  indicesReserva?: string[]
}
type Referencia = { url: string; titulo: string; data: string; fonte: Fonte; ficha?: string; corpo?: string }
export type Espera = { canal: string; url: string; data: string; chave: string; desde: number }
export type Leitura = {
  chave: string
  dia: string
  etag?: string
  retomarEm?: number
  assinatura: string
  indice: string
  evidencia?: Prova
  triagem?: 'pendente' | 'concluida'
  decisaoPista?: 'prova' | 'rever' | 'irrelevante' | 'semEvidencia'
  verificouNegativa?: boolean
  metadados?: string
  alteracaoPendente?: boolean
  primeiraPendente?: boolean
}
export function permitido(c = catalogo, agora = Date.now()) {
  return (
    c.execucao_automatica === true &&
    c.publicacao_automatica === true &&
    c.modo === 'APLICAR' &&
    c.periodicidade_horas === 2 &&
    c.fuso === 'Europe/Lisbon' &&
    Date.parse(c.inicio) <= agora
  )
}
export function urlIndice(f: Fonte) {
  return f.indice ?? f.url
}
const canalVideo = (url: string) =>
  url.match(/^https:\/\/www\.youtube\.com\/feeds\/videos\.xml\?channel_id=(UC[a-zA-Z0-9_-]{22})$/)?.[1]
export function fontesAtivas(todas: Fonte[] = catalogo.fontes) {
  const ids = new Set<string>(),
    urls = new Set<string>()
  for (const f of todas) {
    if (
      !/^F\d{2,}$/.test(f.id) ||
      ids.has(f.id) ||
      !reservasValidas(f) ||
      (f.videos !== undefined && (!['F51', 'F66'].includes(f.id) || !canalVideo(f.videos))) ||
      (f.formato === 'Atom' && !canalVideo(urlIndice(f))) ||
      !['RSS', 'API', 'Web', 'Manual', 'Atom', 'Sitemap'].includes(f.formato) ||
      (f.ativa !== undefined && typeof f.ativa !== 'boolean')
    )
      throw Error('Catálogo inválido')
    for (const valor of new Set([
      f.url,
      urlIndice(f),
      ...(f.indicesReserva ?? []),
      ...(f.videos ? [f.videos] : []),
    ])) {
      const u = new URL(valor)
      if (
        urls.has(u.href) ||
        u.protocol !== 'https:' ||
        u.port ||
        u.username ||
        u.password ||
        !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname) ||
        /\.(?:internal|local|localhost|onion|invalid|test)$/.test(u.hostname)
      )
        throw Error('Catálogo inválido')
      urls.add(u.href)
    }
    ids.add(f.id)
  }
  return todas.filter(fonteHoraria)
}
const extra = new Set([
  'w3.cinel.pt',
  'www.vorwerk.com',
  'vimagua.pt',
  'irn.justica.gov.pt',
  'www.ccdrc.pt',
  'pgreg-porto.ministeriopublico.pt',
])
// Só URLs públicas no mesmo domínio de um canal instalado. Nunca seguimos
// redirecionamentos, ligações de agregadores, anexos ou destinos do pedido.
export function endereco(link: string, base: string) {
  if (!link || link.length > 1000 || /[\\@\s]|%40|%5c|%0[ad]/i.test(link) || !URL.canParse(link, base)) return
  const u = new URL(link, base)
  if (
    u.origin !== new URL(base).origin ||
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.pathname.length < 10 ||
    /\.(?:pdf|zip|gz|7z|xls[xm]?|docx?|png|jpg|gif|json|xml|csv|mp4|db)\/?$/i.test(u.pathname) ||
    /\/(?:login|admin|logout|registo|entrar|user|wp-admin|feed|rss|downloads?|api)(?:\/|$)/i.test(u.pathname)
  )
    return
  for (const k of [...u.searchParams.keys()]) {
    if (/^(?:utm_\w+|fbclid|gclid)$/i.test(k)) u.searchParams.delete(k)
    else if (!/^(?:p|id|articleid)$/i.test(k) || !/^\d{1,12}$/.test(u.searchParams.get(k) ?? '')) return
  }
  u.hash = ''
  if (u.href !== base) return u.href
}
const limpar = (s: string) => decodeHTML(s).replace(/\s+/g, ' ').trim()
function conteudo(n: Node, nivel = 0): string {
  if (n.type === 2) return n.value
  if (n.type !== 1 || nivel > 10 || /^(script|style|nav|footer|aside|svg|form|noscript)$/i.test(n.name))
    return ''
  return n.children
    .map((x) => conteudo(x, nivel + 1))
    .join(' ')
    .slice(0, 8000)
}
function dataTexto(entrada: string) {
  const pt = entrada.match(/\b(\d{2})[/-](\d{2})[/-](20\d{2})\b/)
  const valor = pt ? [pt[3], pt[2], pt[1]].join('-') : entrada.match(/\b20\d{2}-\d\d-\d\d/)?.[0]
  if (valor && Number.isFinite(Date.parse(valor)) && new Date(valor).toISOString().slice(0, 10) === valor)
    return valor
  return ''
}
function dataMadeira(texto: string) {
  const partes = texto.match(/^(\d{1,2}) (\w{3}), (20\d{2}), \d\d:\d\d$/i)
  if (!partes) return ''
  const mes =
    'jan fev mar abr mai jun jul ago set out nov dez'.split(' ').indexOf(partes[2].toLowerCase()) + 1
  return dataTexto([partes[3], String(mes).padStart(2, '0'), partes[1].padStart(2, '0')].join('-'))
}
function pagina(html: string, lista: boolean, id = '', url = '') {
  if (!/<(?:html|article|main|body|section|div|a\s|p[ >])/i.test(html)) throw new FalhaResposta('formato')
  const raiz = parse(html)
  const links: { href: string; titulo: string }[] = []
  let titulo = '',
    data = '',
    modificado = '',
    tempo = ''
  const paragrafos: string[] = [],
    principais: string[] = []
  walkSync(raiz, (n) => {
    if (n.type !== 1) return
    if (lista) {
      if (n.name === 'a' && n.attributes.href && links.length < 700)
        links.push({
          href: decodeHTML(n.attributes.href),
          titulo: limpar((id === 'F31' && n.attributes.title) || conteudo(n)).slice(0, 450),
        })
      return
    }
    if (n.name === 'meta') {
      const tag = n.attributes.property || n.attributes.name
      if (tag === 'article:published_time' || tag === 'datePublished')
        data = dataTexto(n.attributes.content ?? '')
      if (tag === 'article:modified_time' || tag === 'dateModified')
        modificado = dataTexto(n.attributes.content ?? '')
    }
    if (id === 'F52' && n.name === 'span' && !tempo) tempo = dataMadeira(limpar(conteudo(n)))
    if (n.name === 'time' && !tempo) tempo = dataTexto(n.attributes.datetime ?? conteudo(n))
    if (n.name === 'h1' && !titulo) titulo = limpar(conteudo(n)).slice(0, 240)
    const incluir = paragrafoSeguimento(n, url)
    if (incluir !== undefined) {
      if (incluir && principais.length < 100) {
        const t = limpar(conteudo(n))
        if (t.length > 20) principais.push(t)
      }
      return
    }
    if (n.name !== 'p' || paragrafos.length >= 100) return
    let principal = false
    for (let pai = n.parent; pai?.type === 1; pai = pai.parent) {
      if (
        ['nav', 'aside', 'footer', 'header', 'form', 'script', 'style'].includes(pai.name) ||
        /comment|sidebar|related|social|newsletter|cookie|recomendad/i.test(pai.attributes.class ?? '')
      )
        return
      if (pai.name === 'article' || pai.name === 'main') principal = true
    }
    const t = limpar(conteudo(n))
    if (t.length > 20) {
      paragrafos.push(t)
      if (principal) principais.push(t)
    }
  })
  return {
    links,
    titulo,
    data: data || tempo,
    modificado,
    corpo: (principais.length ? principais : paragrafos).join('. ').slice(0, 12500),
  }
}
const relevante = (s: string) =>
  assunto.test(normalizar(s)) || /\b(?:ccdrc|ccdr centro|russiagate)\b/i.test(s)
const dia = 86400000
// Os índices sindicados não autorizam seguir ligações para outro domínio.
// No CNCS, o comunicado já vem incluído no próprio canal oficial.
const apenasIndice = new Set(['F43', 'F45', 'F48', 'F57', 'F66'])
function pistaIndice(r: Resultado, url: string, data: string, motivo = 'Verificar notícia') {
  r.pistas ??= []
  if (!r.pistas.some((p) => p.fonte === url)) r.pistas.push(pistaPublica(url, data, motivo + ' · ' + r.nome))
}
const nexo = /\b(?:portugal|portugues\w*|ccdrc|lisboa|lisbon)\b/
const sinal = (texto: string) =>
  relevante(texto) ||
  /\b(?:cyber[ -]?attacks?|data breaches|data leaks|ciberataques|dados de utilizadores|expoe nomes|extracao de dados|roubo de dados)\b/.test(
    normalizar(texto),
  )
function textoRss(s: string, cncs = false) {
  // Algumas entradas do CNCS contêm HTML previamente escapado dentro de CDATA.
  // Descodificar apenas texto, nunca o endereço nem instruções vindas do artigo.
  const valor = cncs ? decodeHTML(s) : s
  return limpar(valor.replace(/<[^>]*>/g, ' '))
}
const maxArtigos = 96
function selecionar(
  f: Fonte,
  texto: string,
  agora: number,
  r: Resultado,
  retomas?: Set<string>,
  procurar?: (titulo: string) => boolean,
) {
  const lista: Referencia[] = []
  function adicionar(href: string, titulo: string, data: string, html?: string) {
    if (!titulo || titulo.includes('@') || (!relevante(titulo) && !procurar?.(titulo))) return
    const url = endereco(href, f.url)
    if (!url) return
    if (data && (Date.parse(data) > agora || agora - Date.parse(data) > 31 * dia)) return
    if ((f.tipo === 'Pista' || f.grupo === 'Internacional') && !nexo.test(normalizar(titulo))) return
    if (f.tipo === 'Pista') {
      pistaIndice(
        r,
        url,
        data || new Date(agora).toISOString().slice(0, 10),
        'Verificar possível incidente em Portugal',
      )
    } else {
      // Quando o editor publica o artigo completo, não repetir o pedido ao site.
      const corpo = html && /<p[ >]/i.test(html) ? pagina(html, false, f.id, url).corpo : ''
      lista.push({ url, titulo, data, fonte: f, ...(corpo.length >= 50 && { corpo }) })
    }
  }
  if (f.formato === 'RSS' || f.formato === 'Sitemap' || f.formato === 'Atom') {
    // O CNCS intercala notícias recentes com um arquivo em ordem crescente.
    // O corpo do pedido está limitado antes de chegar ao analisador XML.
    const formato = f.id === 'F09' && f.formato === 'RSS' ? 'ArtigosRSS' : f.formato
    const itens = lerXml(texto, formato, f.id === 'F66' && f.formato === 'RSS' ? Infinity : 250)
    const canal = f.formato === 'Atom' ? canalVideo(urlIndice(f)) : undefined
    if (f.formato === 'Atom' && (!canal || (itens.length && !itens.some((i) => i.canal === canal))))
      throw new FalhaResposta('formato')
    r.lidas = itens.length
    const hoje = local(agora)
    for (const i of itens) {
      const ms = Date.parse(i.pubDate)
      const semData = !i.pubDate.trim() && (f.id === 'F43' || f.id === 'F57')
      if (!semData && (!Number.isFinite(ms) || ms > agora || agora - ms > 30 * dia)) continue
      const data = semData ? hoje : local(ms)
      const titulo = textoRss(i.title, f.id === 'F66')
      if (!titulo || titulo.includes('@')) continue
      if (f.id === 'F67') {
        // RSS nacional do THREAT.PT, apenas metadados. Sem abrir páginas, imagens ou links.
        const url = casoThreat(i.link.trim())
        if (url && !r.pistas?.some((p) => p.fonte === url) && !/[<>]|https?:|\d{9}/i.test(titulo))
          (r.pistas ??= []).push(pistaPublica(url, data, 'THREAT.PT · ' + titulo.slice(0, 180)))
        continue
      }
      if (!f.indice || (!apenasIndice.has(f.id) && f.id !== 'F51')) {
        adicionar(i.link.trim(), titulo, data, i.html)
        continue
      }
      const corpo = textoRss(i.description, f.id === 'F66')
      const total = titulo + ' ' + corpo
      if (!sinal(total) && !procurar?.(titulo) && !(f.id === 'F66' && retomas?.has(i.link.trim()))) continue
      if (f.formato === 'Atom') {
        // Só o Atom do canal oficial. Não seguimos os links nem abrimos os vídeos.
        if (i.canal === canal && /^[a-zA-Z0-9_-]{11}$/.test(i.video ?? ''))
          pistaIndice(r, 'https://www.youtube.com/watch?v=' + i.video, data, 'Verificar vídeo')
        continue
      }
      const url = endereco(i.link.trim(), f.url)
      if (!url) continue
      const caminho = new URL(url).pathname
      if (f.id === 'F51') {
        if (caminho.startsWith('/news/')) lista.push({ url, titulo, data, fonte: f })
      } else if (f.id === 'F66') {
        if (!/^\/pt\/detalhe\/art\/\d+\/[^/]+\/?$/.test(caminho)) continue
        if (corpo.length >= 50) lista.push({ url, titulo, data, fonte: f, corpo })
        else pistaIndice(r, url, data, 'Verificar comunicado')
      } else if (f.id === 'F45') {
        if (/^\/20\d\d\/\d\d\/\d\d\//.test(caminho)) {
          if (procurar?.(titulo)) lista.push({ url, titulo, data, fonte: f })
          else pistaIndice(r, url, data)
        }
      } else if (f.id === 'F43' || f.id === 'F57') {
        if (!nexo.test(normalizar(total))) continue
        if (f.id === 'F43' && !caminho.startsWith('/media-press/newsroom/news/')) continue
        if (f.id === 'F57' && !caminho.startsWith('/en/incidents/')) continue
        pistaIndice(
          r,
          url,
          data,
          semData ? 'Data de deteção, publicação por confirmar' : 'Verificar ligação a Portugal',
        )
      }
    }
  } else if (f.formato === 'Web') {
    const { links } = pagina(texto, true, f.id)
    if (!links.length) throw new FalhaResposta('formato')
    if (f.id === 'F31') {
      // As duas tabelas repetem as decisões. A coluna do número não tem sumário.
      const vistos = new Set<string>()
      for (const { href, titulo } of links) {
        const url = endereco(href, f.url)
        if (!url || vistos.has(url) || !/^\/tc\/acordaos\/20\d{6}\.html$/.test(new URL(url).pathname))
          continue
        const data = dataTexto(titulo.replaceAll('.', '/'))
        if (!data) continue
        vistos.add(url)
        if (Date.parse(data) <= agora && agora - Date.parse(data) <= 30 * dia)
          lista.push({ url, titulo: 'Acórdão', data, fonte: f })
      }
      if (!vistos.size) throw new FalhaResposta('formato')
      r.lidas = vistos.size
    } else {
      r.lidas = links.length
      for (const { href, titulo } of links) adicionar(href, titulo, dataTexto(titulo) || dataTexto(href))
    }
  } else throw new FalhaResposta('formato')
  return lista
}
async function mapear<T, U>(itens: T[], fn: (item: T) => Promise<U>) {
  let i = 0
  const saida: U[] = []
  await Promise.all(
    Array.from({ length: Math.min(itens.length, 8) }, async () => {
      while (i < itens.length) {
        const k = i++
        saida[k] = await fn(itens[k])
      }
    }),
  )
  return saida
}
const local = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' })

// Uma pista não é autorização para seguir uma ligação. Reconstituir o destino
// apenas para artigos do próprio editor ou autoridade. Nenhum URL de discussão,
// vídeo, catálogo, ficheiro judicial ou agregador entra no leitor de artigos.
function retomarPista(p: PistaPendente, fontes: Fonte[], hoje: string, grok = false): Referencia | undefined {
  if (p.id !== idPublica(p.fonte) || !p.data || dataTexto(p.data) !== p.data || p.data > hoje) return
  const canais = fontes.filter(
    (f) =>
      fonteHoraria(f) &&
      ['Oficial', 'Imprensa'].includes(f.tipo) &&
      ['RSS', 'Web', 'Sitemap'].includes(f.formato) &&
      !['F31', 'F43', 'F66'].includes(f.id) &&
      p.fonte !== urlIndice(f) &&
      endereco(p.fonte, f.url) === p.fonte,
  )
  const porCaminho = canais.filter((f) => p.fonte.startsWith(f.url))
  // Os feeds de secções diferentes do mesmo jornal podem apontar para
  // o mesmo artigo. Só desempatar se forem do mesmo tipo e origem.
  const mesmoEditor = grok && canais.every((f) => f.tipo === 'Imprensa' && f.formato === 'RSS' && !f.indice)
  const fonte = grok
    ? porCaminho.length === 1
      ? porCaminho[0]
      : canais.length === 1 || mesmoEditor
        ? canais[0]
        : undefined
    : p.canal
      ? canais.find((f) => f.id === p.canal)
      : (canais.find((f) => p.titulo.endsWith(' · ' + f.nome)) ??
        (canais.length === 1 ? canais[0] : porCaminho.length === 1 ? porCaminho[0] : undefined))
  if (!fonte) return
  const caminho = new URL(p.fonte).pathname
  if (fonte.id === 'F45' && !/^\/20\d\d\/\d\d\/\d\d\//.test(caminho)) return
  if (fonte.id === 'F51' && !caminho.startsWith('/news/')) return
  // Não usar o título privado da fila como título de notícia nem assumir
  // que uma data de deteção de um índice Web é a data de publicação.
  return { fonte, url: p.fonte, titulo: '', data: grok || fonte.formato === 'Web' ? '' : p.data }
}
export async function observar(
  registos: Registo[],
  anteriores: Map<string, Leitura>,
  agora = Date.now(),
  fontes = fontesAtivas(),
  opcoes: {
    manual?: boolean
    grok?: ReturnType<typeof pesquisaGrok>
    apenasGrok?: boolean
    apenasInvestigacao?: boolean
    rascunhos?: Alvo[]
    fila?: Espera[]
    ia?: { token?: string }
    pistas?: {
      pendentes: PistaPendente[]
      acompanhadas?: PistaPendente[]
      arquivadas: Set<string> | ((ids: string[]) => Set<string>)
    }
  } = {},
) {
  const { grok } = opcoes
  const inicio = performance.now()
  const hoje = local(agora)
  const limite = AbortSignal.timeout(65_000)
  const destino = (url: string, max: number, etag?: string) => ({
    url,
    max,
    signal: AbortSignal.any([limite, AbortSignal.timeout(6000)]),
    etag,
  })
  const leituras: Leitura[] = [],
    provas: Prova[] = []
  const analises: (Candidato & { leitura: Leitura; referencia: Referencia; canal: Resultado })[] = []
  // O limite pertence ao domínio, mesmo quando o 429 veio de um artigo.
  const pausas = new Map<string, Leitura>()
  const chavePausa = (host: string) => resumo('http_429 ' + host)
  function emPausa(host: string) {
    return pausas.has(host) || (anteriores.get(chavePausa(host))?.retomarEm ?? 0) > agora
  }
  function verificarLimite(r: Resultado) {
    const m = r.movimentos?.at(-1)
    if (!m || !('status' in m) || m.status !== 429) return
    const pausa = m.aguardarMs ?? (r.id === 'F57' ? 6 : 2) * 3600000
    m.aguardarMs = pausa
    const retomarEm = Math.max(agora + pausa, pausas.get(m.dominio)?.retomarEm ?? 0)
    r.retomarEm = retomarEm
    pausas.set(m.dominio, { chave: chavePausa(m.dominio), dia: hoje, retomarEm, assinatura: '', indice: '' })
  }
  // A F66 publica o texto no próprio RSS. Só retomar a pista através de uma
  // entrada do mesmo canal, com URL canónico e identificador coincidentes.
  const comunicados = new Set<string>()
  const acompanhamento = new Set(opcoes.pistas?.acompanhadas?.map((p) => p.id))
  const anterioresPistas = [...(opcoes.pistas?.pendentes ?? []), ...(opcoes.pistas?.acompanhadas ?? [])]
  const cncs = fontes.find(
    (f) => f.id === 'F66' && fonteHoraria(f) && f.tipo === 'Oficial' && f.formato === 'RSS',
  )
  if (cncs)
    for (const p of anterioresPistas) {
      if (
        (!p.canal || p.canal === cncs.id || grok?.sinais.get(p.fonte)?.id === p.id) &&
        p.id === idPublica(p.fonte) &&
        p.data <= hoje &&
        dataTexto(p.data) === p.data &&
        p.data &&
        endereco(p.fonte, cncs.url) === p.fonte &&
        /^\/pt\/detalhe\/art\/\d+\/[^/]+\/?$/.test(new URL(p.fonte).pathname)
      )
        comunicados.add(p.fonte)
    }
  let pesquisa: ReturnType<typeof pesquisaPistas> | undefined
  const privados = opcoes.rascunhos?.length ? pesquisarRascunhos(opcoes.rascunhos) : undefined
  const procurar = (titulo: string) =>
    !!(grok?.relevante(titulo) || pesquisa?.relevante(titulo) || privados?.relevante(titulo))
  const lerCanal = async (f: Fonte) => {
    const r: Resultado = { id: f.id, nome: f.nome, lidas: 0, selecionadas: [], falhou: false }
    let links: Referencia[] = []
    const indiceUrl = urlIndice(f)
    const feed = canais.find((c) => c.url === indiceUrl)
    const chaveCanal = resumo('lista ' + f.id + ' ' + indiceUrl + ' ' + f.formato)
    const cache = anteriores.get(chaveCanal)
    if (emPausa(new URL(indiceUrl).hostname)) {
      // A pausa do índice não corresponde a um artigo em falta.
      r.movimentos = [{ dominio: new URL(indiceUrl).hostname, estado: 'adiada' }]
      r.falhou = true
      r.falha = 'pausa_429'
      const host = new URL(indiceUrl).hostname
      r.retomarEm = (pausas.get(host) ?? anteriores.get(chavePausa(host)))?.retomarEm
      return { r, links }
    }
    const lerIndice = () =>
      consultar(
        r,
        'indice',
        destino(
          indiceUrl,
          f.formato === 'Web' || f.id === 'F66' ? 3_000_000 : 1_500_000,
          cache?.dia === hoje &&
            !(f.id === 'F66' && comunicados.size) &&
            !(f.id === 'F67' && grok) &&
            !((pesquisa?.ativa || privados) && ['Oficial', 'Imprensa'].includes(f.tipo))
            ? cache.etag
            : undefined,
        ),
        (corpo) => {
          if (!corpo && cache) {
            r.inalterada = true
            return
          }
          if (!corpo) throw new FalhaResposta('formato')
          if (feed && ('grupo' in feed || !feed.prefixo)) {
            const res = analisar(feed, corpo.texto, agora)
            Object.assign(r, res)
            // HIBP fornece metadados. O domínio .pt por si só não confirma o alcance nacional.
            if (!('grupo' in feed)) {
              r.pistas = res.selecionadas
                .filter(
                  (c) =>
                    !registos.some((b) => b.trabalho.fontes.includes(c.fontes[0])) &&
                    agora - Date.parse(c.data) <= 8 * dia,
                )
                .map((c) => pistaPublica(c.fontes[0], c.data, 'Verificar âmbito em Portugal · ' + c.entidade))
              r.selecionadas = []
            }
          } else {
            // A pesquisa privada também procura o nome da entidade em comunicados
            // cujo título não menciona o incidente. Não envia consultas às fontes.
            links = selecionar(f, corpo.texto, agora, r, comunicados, procurar)
            // Reutilizar 304 apenas se a lista anterior não deixou artigos por cruzar.
            if (!links.length && corpo.etag)
              leituras.push({ chave: chaveCanal, dia: hoje, etag: corpo.etag, assinatura: '', indice: '' })
          }
        },
      )
    await lerIndice()
    // Um corte transitório do transporte não implica uma recusa HTTP.
    if (repetirIndiceCNCS(f.id, r.falha) && !limite.aborted) {
      r.falhou = false
      delete r.falha
      await lerIndice()
    }
    verificarLimite(r)
    if (f.id === 'F31') {
      await consultarReservasTC(f, r, agora, { limite, destino, emPausa, verificarLimite })
      // Ler no máximo quatro decisões por ronda, sem bloquear a fila por uma falha.
      links = links
        .filter((l) => {
          const anterior = anteriores.get(chave(l))
          return !anterior || (anterior.retomarEm && anterior.retomarEm <= agora)
        })
        .sort(
          (a, b) => (anteriores.get(chave(a))?.retomarEm ?? 0) - (anteriores.get(chave(b))?.retomarEm ?? 0),
        )
        .slice(0, 4)
    }
    return { r, links }
  }
  // Ler primeiro o RSS nacional para pesquisar os casos novos logo nesta ronda.
  const nacional = opcoes.pistas && !opcoes.apenasGrok && fontes.find((f) => f.id === 'F67')
  const rss = nacional ? await lerCanal(nacional) : undefined
  if (opcoes.pistas && !opcoes.apenasGrok) {
    const novas = opcoes.apenasInvestigacao ? [] : (rss?.r.pistas ?? []).map((p) => ({ ...p, canal: 'F67' }))
    const ignorar = opcoes.pistas.arquivadas
    const arquivo = typeof ignorar === 'function' ? ignorar(novas.map((p) => p.id)) : ignorar
    pesquisa = pesquisaPistas([...opcoes.pistas.pendentes, ...novas.filter((p) => !arquivo.has(p.id))], grok)
  }
  const canaisLidos = await mapear(fontes, async (f) => (f.id === 'F67' && rss ? rss : lerCanal(f)))
  // Os canais de vídeo são parciais. Conservar a falha do índice principal
  // e consultar cada alternativa uma única vez, em série, depois dos índices.
  for (const [i, { r }] of canaisLidos.entries()) {
    const f = fontes[i]
    if (
      !r.falhou ||
      !f.videos ||
      limite.aborted ||
      r.falha === 'http_429' ||
      r.falha === 'pausa_429' ||
      emPausa('www.youtube.com')
    )
      continue
    const video: Resultado = { id: f.id, nome: f.nome, lidas: 0, selecionadas: [], falhou: false }
    const alternativa = { ...f, formato: 'Atom', indice: f.videos }
    await consultar(video, 'indice', destino(f.videos, 500_000), (corpo) => {
      if (!corpo) throw new FalhaResposta('formato')
      selecionar(alternativa, corpo.texto, agora, video)
    })
    verificarLimite(video)
    r.movimentos?.push(...(video.movimentos ?? []))
    if (!video.falhou) {
      r.apenasVideos = true
      r.lidas = video.lidas
      r.pistas = video.pistas
    }
  }
  const resultados = canaisLidos.map((c) => c.r)
  const porId = new Map(resultados.map((r) => [r.id, r]))
  const candidatos = new Map<string, Referencia>()
  for (const c of canaisLidos) for (const l of c.links) if (!candidatos.has(l.url)) candidatos.set(l.url, l)
  const motivos = new Map<string, MotivoPendente>()
  const negativas = new Set<string>()
  const reabrir = new Set<string>()
  const triagem: PlanoPistas = {
    motivos,
    semEvidencia: negativas,
    reabrir,
    emLeitura: new Set(),
    analisadas: new Set(),
    irrelevantes: new Set(),
    semNovidade: new Map(),
  }
  const filaEditorial = new Set<string>()
  let arquivadas: Set<string> | undefined
  if (opcoes.pistas) {
    // O mesmo URL pode estar no índice, no backoffice e na fila de retoma.
    // Preferir os metadados atuais e fazer no máximo uma leitura por URL.
    const novas = resultados.flatMap((r) => (r.pistas ?? []).map((p) => ({ ...p, canal: r.id })))
    const pistas = [...anterioresPistas, ...novas]
    const arquivo = opcoes.pistas.arquivadas
    arquivadas =
      typeof arquivo === 'function'
        ? arquivo([
            ...pistas.map((p) => p.id),
            ...[...(grok?.referencias ?? [])].map(idPublica),
            ...[...candidatos.keys()].map(idPublica),
            ...(opcoes.fila ?? []).map((r) => idPublica(r.url)),
          ])
        : arquivo
    for (const p of pistas) {
      if (arquivadas.has(p.id) && !acompanhamento.has(p.id)) continue
      const comunicado = comunicados.has(p.fonte) && p.id === idPublica(p.fonte)
      // Grok é a origem da pista, não o canal que pode confirmar a notícia.
      // Resolver o canal pelo endereço revalidado, nunca pelo título privado.
      const sinal = p.canal === 'grok' && grok?.sinais.get(p.fonte)?.id === p.id
      if (sinal)
        for (const url of grok?.adicionais.get(p.fonte) ?? []) {
          const outra = retomarPista({ ...p, id: idPublica(url), fonte: url }, fontes, hoje, true)
          if (!outra || arquivadas.has(idPublica(url))) continue
          filaEditorial.add(url)
          if (!candidatos.has(url)) candidatos.set(url, outra)
        }
      const l = comunicado ? candidatos.get(p.fonte) : retomarPista(p, fontes, hoje, sinal)
      if (!l || (comunicado && (l.fonte.id !== 'F66' || !l.corpo))) {
        const fonte = comunicado && porId.get('F66')
        motivos.set(
          p.id,
          fonte && fonte.falhou
            ? fonte.falha === 'pausa_429'
              ? 'adiada'
              : 'fonte_indisponivel'
            : 'revisao_editorial',
        )
        continue
      }
      triagem.emLeitura.add(p.id)
      filaEditorial.add(l.url)
      if (!candidatos.has(l.url)) candidatos.set(l.url, l)
    }
  }
  // Reconsulta periódica apenas de fontes conhecidas das versões públicas.
  for (const r of opcoes.apenasGrok || opcoes.apenasInvestigacao ? [] : registos) {
    const recente = Math.max(
      Date.parse(r.trabalho.data),
      r.estado === 'Publicada' ? Date.parse(r.atualizada) : 0,
    )
    if (!r.publicada || (!r.trabalho.emInvestigacao && agora - recente > catalogo.dias_recentes * dia))
      continue
    for (const link of r.trabalho.fontes) {
      const host = new URL(link).hostname
      const f = fontes.find(
        (x) => x.tipo !== 'Pista' && x.tipo !== 'Catálogo' && new URL(x.url).hostname === host,
      )
      if (f && ((apenasIndice.has(f.id) && !(f.id === 'F45' && opcoes.pistas)) || f.id === 'F31')) continue
      if (f?.id === 'F45' && !/^\/20\d\d\/\d\d\/\d\d\//.test(new URL(link).pathname)) continue
      if (!f && (!extra.has(host) || catalogo.fontes.some((x) => new URL(x.url).hostname === host))) continue
      const url = endereco(link, 'https://' + host + '/')
      if (!url || candidatos.has(url)) continue
      const fonte = f ?? {
        id: 'entidade',
        tipo: 'Oficial',
        nome: 'Comunicados das entidades',
        url: 'https://' + host + '/',
        formato: 'Web',
        grupo: 'Portugal',
        ativa: true,
        configurada: true,
        uso: '',
        teste: '',
      }
      if (!porId.has(fonte.id)) {
        const estado: Resultado = {
          id: fonte.id,
          nome: fonte.nome,
          lidas: 0,
          selecionadas: [],
          falhou: false,
        }
        porId.set(fonte.id, estado)
        resultados.push(estado)
      }
      candidatos.set(url, { url, fonte, titulo: '', data: r.trabalho.data, ficha: r.id })
    }
  }
  const ligacoesAtuais = new Set(registos.flatMap((r) => r.trabalho.fontes))
  const nome = (s: string) => identificador(s).replace(/-portugal$/, '')
  const entidades = new Set(registos.map((r) => nome(r.trabalho.entidade)))
  const pendentes: Referencia[] = []
  function chave(l: Referencia) {
    return resumo(l.fonte.id + ' ' + l.fonte.url + ' ' + l.url)
  }
  function indice(l: Referencia) {
    return resumo(l.titulo + ' ' + l.data + (l.corpo ?? ''))
  }
  // Uma referência adiada só pode voltar pela mesma fonte instalada. Não se
  // guardam títulos, texto dos artigos nem ligações provenientes das fichas.
  const adiadas = new Map<string, Espera>()
  const fila: Espera[] = []
  const origem = (l: Referencia) => resumo(chave(l) + ' ' + l.fonte.formato + ' ' + l.fonte.tipo)
  for (const a of opcoes.fila ?? []) {
    const fonte = fontes.find((f) => f.id === a.canal)
    if (
      !fonte ||
      !fonteHoraria(fonte) ||
      apenasIndice.has(fonte.id) ||
      !['Web', 'RSS', 'Sitemap'].includes(fonte.formato) ||
      ['Pista', 'Catálogo'].includes(fonte.tipo) ||
      ligacoesAtuais.has(a.url) ||
      a.desde > agora ||
      agora - a.desde > 7 * dia ||
      endereco(a.url, fonte.url) !== a.url ||
      (a.data && (Date.parse(a.data) > agora || agora - Date.parse(a.data) > 31 * dia))
    )
      continue
    const l = { fonte, url: a.url, titulo: '', data: a.data }
    if (origem(l) !== a.chave) continue
    if (!candidatos.has(l.url)) candidatos.set(l.url, l)
    adiadas.set(a.chave, a)
  }
  function reutilizavel(l: Referencia, anterior: Leitura) {
    if (opcoes.apenasInvestigacao && (filaEditorial.has(l.url) || procurar(l.titulo))) return false
    if (grok?.sinais.has(l.url) || grok?.referencias.has(l.url)) return false
    const p = anterior.evidencia
    return (
      (!opcoes.ia || anterior.triagem === 'concluida') &&
      // Reavaliar uma única vez as pendências guardadas com a regra antiga.
      !(
        opcoes.ia &&
        filaEditorial.has(l.url) &&
        anterior.decisaoPista === 'rever' &&
        !anterior.verificouNegativa
      ) &&
      (anterior.indice === indice(l) || (!l.titulo && filaEditorial.has(l.url))) &&
      (!filaEditorial.has(l.url) || !!anterior.decisaoPista) &&
      (!p ||
        (p.id
          ? registos.some((r) => r.id === p.id && r.versao === p.versao)
          : !ligacoesAtuais.has(l.url) && !entidades.has(nome(p.entidade))))
    )
  }
  for (const l of candidatos.values()) {
    // Uma pista arquivada à mão não volta pela fila de retoma. As fontes
    // das notícias públicas continuam elegíveis para correções posteriores.
    const id = idPublica(l.url)
    if (
      arquivadas?.has(id) &&
      !ligacoesAtuais.has(l.url) &&
      !(acompanhamento.has(id) && filaEditorial.has(l.url))
    )
      continue
    if (
      opcoes.apenasGrok &&
      grok &&
      !grok.sinais.has(l.url) &&
      !grok.referencias.has(l.url) &&
      !grok.relevante(l.titulo + ' ' + (l.corpo ?? ''))
    )
      continue
    if (opcoes.apenasInvestigacao && !filaEditorial.has(l.url) && !procurar(l.titulo + ' ' + (l.corpo ?? '')))
      continue
    const anterior = anteriores.get(chave(l))
    if (
      anterior?.dia === hoje &&
      !(acompanhamento.has(id) && !l.corpo) &&
      reutilizavel(l, anterior) &&
      !((opcoes.manual || opcoes.ia) && ligacoesAtuais.has(l.url))
    ) {
      semPedido(porId.get(l.fonte.id)!, l.url, 'cache')
      if (anterior.evidencia) provas.push(anterior.evidencia)
      reutilizarPista(l, anterior)
    } else pendentes.push(l)
  }
  // Alternar domínios antes de limitar o lote. Dentro de cada domínio,
  // retomar o que ficou por abrir e deixar as releituras do dia para o fim.
  function prioridade(l: Referencia) {
    // Priorizar referências diretas sobre coincidências de palavras do mesmo domínio.
    // As leituras adiadas há mais tempo mantêm a precedência.
    if (grok?.sinais.has(l.url) || grok?.referencias.has(l.url)) return -0.9
    if (['Oficial', 'Imprensa'].includes(l.fonte.tipo) && procurar(l.titulo)) return -0.75
    const espera = adiadas.get(origem(l))
    if (espera) return (espera.desde - agora) / dia - 1
    const anterior = anteriores.get(chave(l))
    if (!anterior || !reutilizavel(l, anterior)) return filaEditorial.has(l.url) ? -0.5 : 0
    return anterior.dia === hoje ? 2 : 1
  }
  const dominio = (l: Referencia) => new URL(l.url).hostname
  const ordem = new Map<string, number>()
  const priorizadas = pendentes
    .map((l) => ({ l, prioridade: prioridade(l) }))
    .sort((a, b) => a.prioridade - b.prioridade)
    .map(({ l, prioridade }) => {
      const host = dominio(l)
      const vez = ordem.get(host) ?? 0
      ordem.set(host, vez + 1)
      return { l, vez, prioridade }
    })
    .sort(
      (a, b) =>
        a.vez - b.vez ||
        a.prioridade - b.prioridade ||
        Number(b.l.fonte.tipo === 'Oficial') - Number(a.l.fonte.tipo === 'Oficial'),
    )
    .map(({ l }) => l)
  const guardar = (l: Referencia) => {
    if (
      l.corpo ||
      l.fonte.id === 'F31' ||
      fila.length >= 2 * maxArtigos ||
      l.ficha ||
      ligacoesAtuais.has(l.url)
    )
      return
    const id = origem(l)
    fila.push(adiadas.get(id) ?? { canal: l.fonte.id, url: l.url, data: l.data, chave: id, desde: agora })
  }
  function adiar(l: Referencia) {
    if (filaEditorial.has(l.url)) motivos.set(idPublica(l.url), 'adiada')
    semPedido(porId.get(l.fonte.id)!, l.url, 'adiada')
    guardar(l)
  }
  for (const l of priorizadas.slice(maxArtigos)) adiar(l)
  // Um pedido de artigo de cada vez por domínio, até oito domínios em paralelo.
  const lotes = Map.groupBy(priorizadas.slice(0, maxArtigos), dominio)
  await mapear([...lotes.values()], async (lote) => {
    for (const l of lote) {
      if (limite.aborted || performance.now() - inicio >= 58_000 || emPausa(dominio(l))) adiar(l)
      else await ler(l)
    }
  })
  function reutilizarPista(l: Referencia, anterior: Leitura) {
    if (!filaEditorial.has(l.url) || !anterior.decisaoPista) return
    const id = idPublica(l.url)
    if (anterior.decisaoPista === 'semEvidencia') return
    if (anterior.decisaoPista === 'rever') {
      motivos.set(id, 'revisao_editorial')
      return
    }
    triagem.analisadas.add(id)
    if (anterior.decisaoPista === 'irrelevante') triagem.irrelevantes.add(id)
  }
  async function ler(l: Referencia) {
    const r = porId.get(l.fonte.id)!
    const anterior = anteriores.get(chave(l))
    const operacao = l.ficha || ligacoesAtuais.has(l.url) ? 'seguimento' : 'artigo'
    const retomar = adiadas.has(origem(l)) || filaEditorial.has(l.url)
    // Uma falha do índice RSS não implica que o artigo direto esteja em baixo.
    // Só tentar uma referência já validada pelo catálogo. Respeitar bloqueios
    // e limites do editor, sem seguir redirecionamentos nem consultar o X.
    const doGrok = grok?.sinais.has(l.url) || grok?.referencias.has(l.url)
    const direto =
      doGrok &&
      r.falha &&
      !['pausa_429', 'http_429', 'http_401', 'http_403', 'http_451'].includes(r.falha) &&
      (new URL(urlIndice(l.fonte)).hostname !== new URL(l.url).hostname ||
        /^(?:formato|http_30[1278]|http_404|http_5\d\d)$/.test(r.falha))
    if (retomar && r.falhou && !direto) {
      adiar(l)
      if (filaEditorial.has(l.url) && r.falha !== 'pausa_429')
        motivos.set(idPublica(l.url), 'fonte_indisponivel')
      return
    }
    const rssArquivo = !l.corpo && arquivoRSS(l.fonte.id, urlIndice(l.fonte), l.url)
    const etag = anterior && reutilizavel(l, anterior) ? anterior.etag : undefined
    let concluido = false
    function processar(resposta: { texto: string; etag?: string } | null) {
      if (!resposta && anterior && etag) {
        concluido = true
        if (l.fonte.id === 'entidade') r.lidas++
        leituras.push({ ...anterior, dia: hoje, indice: indice(l) })
        if (anterior.evidencia) provas.push(anterior.evidencia)
        reutilizarPista(l, anterior)
        return
      }
      if (!resposta) throw new FalhaResposta('formato')
      const entrada = rssArquivo ? artigoRSS(resposta.texto, l.url, agora) : undefined
      const art = l.corpo
        ? { titulo: l.titulo, corpo: l.corpo, data: l.data, modificado: '' }
        : entrada
          ? { ...pagina(entrada.html, false, l.fonte.id, l.url), titulo: entrada.titulo, data: entrada.data }
          : pagina(resposta.texto, false, l.fonte.id, l.url)
      if (art.corpo.length < 50) throw new FalhaResposta('formato')
      const assinatura = resumo(art.corpo)
      const titulo = art.titulo || l.titulo
      const metadados = resumo([titulo, art.data, art.modificado].join(' '))
      const alterado = !!anterior && (assinatura !== anterior.assinatura || !!anterior.alteracaoPendente)
      const mesmosMetadados = anterior?.metadados === metadados
      const data = (alterado && art.modificado) || art.data || l.data
      const artigo = {
        canal: l.fonte.id,
        nome: l.fonte.nome,
        tipo: l.fonte.tipo,
        url: l.url,
        titulo,
        corpo: art.corpo,
        data,
        ficha: l.ficha,
        alterado,
        primeiraLeitura:
          !anterior ||
          !!anterior.primeiraPendente ||
          (filaEditorial.has(l.url) && !anterior.decisaoPista && anterior.triagem !== 'pendente'),
      }
      const leitura: Leitura = {
        chave: chave(l),
        dia: hoje,
        etag: resposta.etag,
        assinatura,
        metadados,
        indice: indice(l),
      }
      leituras.push(leitura)
      if (l.fonte.id === 'entidade') r.lidas++
      concluido = true
      if (opcoes.ia) leitura.triagem = 'concluida'
      if (anterior && !alterado && mesmosMetadados && reutilizavel(l, anterior)) {
        leitura.evidencia = anterior.evidencia
        leitura.decisaoPista = anterior.decisaoPista
        leitura.verificouNegativa = anterior.verificouNegativa
        reutilizarPista(l, anterior)
        if (anterior.evidencia) provas.push(anterior.evidencia)
        return
      }
      // A publicação altera a versão e invalida a prova anterior. Se a fonte
      // já integra a ficha e o artigo é idêntico, não reaplicar os mesmos
      // factos nem pedir uma segunda decisão ao modelo para a nova versão.
      if (ligacoesAtuais.has(l.url) && !alterado && mesmosMetadados && anterior?.triagem === 'concluida')
        return
      // A jurisprudência pode conter dados pessoais. Só o URL e a data
      // passam à triagem privada, nunca o texto da decisão nem uma coima inferida.
      if (l.fonte.id === 'F31') {
        if (
          /\b(?:cnpd|rgpd|protecao de dados|violacao de dados|fuga de dados|ciberataque)\b/.test(
            normalizar(art.corpo),
          )
        )
          pistaIndice(r, l.url, l.data, 'Rever acórdão')
        return
      }
      const evidencia = prova(artigo, registos, hoje)
      privados?.artigo(artigo)
      pesquisa?.artigo(artigo, !evidencia && semEvidencia(artigo, registos))
      if (grok && (grok.sinais.has(l.url) || grok.relevante(artigo.titulo)))
        grok.artigo(artigo, !evidencia && semEvidencia(artigo, registos))
      const pista =
        (!l.ficha || alterado || (anterior?.metadados && !mesmosMetadados)) &&
        (relevante(titulo) ||
          (l.ficha && relevante(art.corpo)) ||
          (l.fonte.id === 'F51' && sinal(l.titulo)) ||
          (l.corpo && sinal(titulo + ' ' + l.corpo))) &&
        (l.fonte.grupo === 'Portugal' ||
          /\b(?:portugal|portugues\w*|ccdrc|cnpd)\b/.test(normalizar(titulo + ' ' + art.corpo)))
      if (
        opcoes.ia &&
        (evidencia || pista || filaEditorial.has(l.url)) &&
        ['Oficial', 'Imprensa'].includes(artigo.tipo)
      ) {
        analises.push({ artigo, evidencia, leitura, referencia: l, canal: r })
      } else if (evidencia && !opcoes.ia) {
        leitura.evidencia = evidencia
        leitura.decisaoPista = 'prova'
        provas.push(evidencia)
      } else if (pista) {
        leitura.decisaoPista = 'rever'
        triagem.analisadas.add(idPublica(l.url))
        r.pistas ??= []
        r.pistas.push(pistaPublica(l.url, data || hoje, 'Verificar associação ao registo · ' + l.fonte.nome))
      }
    }
    if (l.corpo) {
      // Os RSS do CNCS e do Cibersegurança.pt podem incluir o texto. Reutilizá-lo
      // evita uma segunda ligação e mantém as mesmas regras de prova.
      processar({ texto: l.corpo })
      return
    }
    // Preservar a chave do sinal mesmo que o ECO use a barra final no artigo.
    const urlLeitura =
      doGrok && /^https:\/\/eco\.sapo\.pt\/20\d\d\/\d\d\/\d\d\/[a-z0-9-]+$/i.test(l.url) ? l.url + '/' : l.url
    if (urlLeitura !== l.url) grok?.reservadas.add(urlLeitura)
    await consultar(r, operacao, destino(rssArquivo || urlLeitura, 1_500_000, etag), processar)
    if (!concluido && filaEditorial.has(l.url)) motivos.set(idPublica(l.url), 'fonte_indisponivel')
    if (!concluido && l.fonte.id === 'F51' && l.titulo && !l.ficha)
      pistaIndice(r, l.url, l.data, 'Conferir artigo indisponível')
    verificarLimite(r)
    if (!concluido && l.fonte.id === 'F31')
      leituras.push({
        chave: chave(l),
        dia: hoje,
        retomarEm: agora + 6 * 3600000,
        assinatura: '',
        indice: '',
      })
    if (!concluido && (retomar || emPausa(dominio(l)))) guardar(l)
  }
  const extras = porId.get('entidade')
  const erroExtra = extras?.movimentos?.find((m) => m.estado === 'falha')
  if (extras && !extras.lidas && erroExtra && 'motivo' in erroExtra) {
    extras.falhou = true
    extras.falha = erroExtra.motivo
  }
  // Primeiro os seguimentos identificados e as provas oficiais. O modelo não
  // recebe o estado da base, endereços, rascunhos nem o texto de fichas.
  const prioridadeIA = (a: (typeof analises)[number]) =>
    Number(!!a.evidencia) * 4 +
    Number(!!a.evidencia?.id) * 2 +
    Number(a.artigo.tipo === 'Oficial') +
    Number(filaEditorial.has(a.artigo.url)) +
    9 * Number(anteriores.get(a.leitura.chave)?.triagem === 'pendente')
  analises.sort(
    (a, b) =>
      prioridadeIA(b) - prioridadeIA(a) ||
      b.artigo.data.localeCompare(a.artigo.data) ||
      a.leitura.chave.localeCompare(b.leitura.chave),
  )
  const { ia, resultados: decisoes } = await avaliar(analises, opcoes.ia?.token)
  for (const a of analises) {
    const { leitura, artigo, referencia, canal } = a
    const decisao = decisoes.get(a)
    if (!decisao) {
      motivos.set(idPublica(artigo.url), 'adiada')
      leitura.triagem = 'pendente'
      leitura.alteracaoPendente = artigo.alterado
      leitura.primeiraPendente = artigo.primeiraLeitura
      guardar(referencia)
      continue
    }
    const p = confirmarCampos(a.evidencia, decisao)
    const id = idPublica(artigo.url)
    triagem.analisadas.add(id)
    if (!a.evidencia && semEvidencia(artigo, registos)) {
      leitura.decisaoPista = 'semEvidencia'
      negativas.add(id)
      if (!acompanhamento.has(id)) {
        canal.pistas ??= []
        canal.pistas.push(
          pistaPublica(artigo.url, artigo.data || hoje, 'Acompanhar comunicado · ' + artigo.nome),
        )
      }
      continue
    }
    if (acompanhamento.has(id)) reabrir.add(id)
    if (p) {
      leitura.decisaoPista = 'prova'
      leitura.evidencia = p
      provas.push(p)
    } else if (decisao.decision !== 'irrelevant' || a.evidencia) {
      leitura.decisaoPista = 'rever'
      leitura.verificouNegativa = true
      motivos.set(id, 'revisao_editorial')
      canal.pistas ??= []
      canal.pistas.push(
        pistaPublica(artigo.url, artigo.data || hoje, 'Verificar associação ao registo · ' + artigo.nome),
      )
    } else {
      leitura.decisaoPista = 'irrelevante'
      triagem.irrelevantes.add(id)
    }
  }
  const atuais = provas.filter((p) =>
    p.id ? registos.some((r) => r.id === p.id && r.versao === p.versao) : !ligacoesAtuais.has(p.url),
  )
  const semNovidade = new Set<string>()
  const verificacoes = grok?.concluir(
    atuais,
    motivos,
    resultados.every((r) => r.falhou),
  )
  // As referências usadas para verificar o Grok ficam para decisão do editor.
  const privadas = grok?.reservadas
  const investigacao = pesquisa?.concluir(atuais)
  const estudos = privados?.concluir(atuais)
  const revisoes =
    opcoes.apenasGrok || opcoes.apenasInvestigacao
      ? []
      : cruzar(
          atuais.filter(
            (p) =>
              !grok?.sinais.has(p.url) &&
              !privadas?.has(p.url) &&
              !pesquisa?.reservadas.has(p.url) &&
              !privados?.reservadas.has(p.url),
          ),
          registos,
          resultados,
          semNovidade,
        )
  for (const p of atuais) {
    const id = idPublica(p.url)
    triagem.analisadas.add(id)
    motivos.set(id, 'aguarda_confirmacao')
    if (semNovidade.has(p.url) && p.id && p.versao)
      triagem.semNovidade.set(id, { ficha: p.id, versao: p.versao })
  }
  for (const v of verificacoes ?? []) {
    // O parecer do modelo sobre o artigo não encerra a pista do Grok.
    triagem.irrelevantes.delete(v.id)
    negativas.delete(v.id)
    if (v.estado !== 'adiada' && v.estado !== 'indisponivel') triagem.analisadas.add(v.id)
    motivos.set(
      v.id,
      v.estado === 'adiada'
        ? 'adiada'
        : v.estado === 'indisponivel'
          ? 'fonte_indisponivel'
          : ['pendente', 'parcial'].includes(v.estado)
            ? 'aguarda_confirmacao'
            : 'revisao_editorial',
    )
  }
  if (grok && verificacoes) {
    await complementarGrok(grok, verificacoes, resultados, agora, limite, emPausa, verificarLimite)
  }
  leituras.push(...pausas.values())
  return {
    resultados,
    leituras,
    revisoes,
    fila,
    ...(opcoes.pistas ? { triagem } : {}),
    ...(investigacao ? { investigacao } : {}),
    ...(estudos ? { estudos } : {}),
    ...(verificacoes ? { verificacoesGrok: verificacoes } : {}),
    ...(opcoes.ia ? { ia } : {}),
  }
}
