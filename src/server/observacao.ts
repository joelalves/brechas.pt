import { parse, walkSync, type Node } from 'ultrahtml'
import { decodeHTML } from 'entities'
import catalogo from '../../docs/brechas-pt-fontes.json' with { type: 'json' }
import { fonteHoraria } from '../data/pesquisa.ts'
import { normalizar } from '../data/busqueda.ts'
import { consultar, FalhaResposta, semPedido } from './ligacoes.ts'
import { analisar, canais, rss, type Resultado } from './fontes.ts'
import { assunto, cruzar, pistaPublica, prova, resumo, type Prova } from './provas.ts'
import type { Registo } from './editorial.ts'

export type Fonte = (typeof catalogo.fontes)[number]
type Referencia = { url: string; titulo: string; data: string; fonte: Fonte; ficha?: string }
export type Leitura = {
  chave: string
  dia: string
  etag?: string
  assinatura: string
  indice: string
  evidencia?: Prova
}
export function permitido(c = catalogo, agora = Date.now()) {
  return (
    c.execucao_automatica === true &&
    c.publicacao_automatica === true &&
    c.modo === 'APLICAR' &&
    c.periodicidade_horas === 1 &&
    Date.parse(c.inicio) <= agora
  )
}
export function fontesAtivas(todas: Fonte[] = catalogo.fontes) {
  const ids = new Set<string>(),
    urls = new Set<string>()
  for (const f of todas) {
    const u = new URL(f.url)
    if (
      !/^F\d{2,}$/.test(f.id) ||
      ids.has(f.id) ||
      urls.has(u.href) ||
      u.protocol !== 'https:' ||
      u.port ||
      u.username ||
      u.password ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname) ||
      /\.(?:internal|local|localhost|onion|invalid|test)$/.test(u.hostname) ||
      !['RSS', 'API', 'Web', 'Manual'].includes(f.formato) ||
      (f.ativa !== undefined && typeof f.ativa !== 'boolean')
    )
      throw Error('Catálogo inválido')
    ids.add(f.id)
    urls.add(u.href)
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
function pagina(html: string, lista: boolean) {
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
        links.push({ href: decodeHTML(n.attributes.href), titulo: limpar(conteudo(n)).slice(0, 450) })
      return
    }
    if (n.name === 'meta') {
      const tag = n.attributes.property || n.attributes.name
      if (tag === 'article:published_time' || tag === 'datePublished')
        data = dataTexto(n.attributes.content ?? '')
      if (tag === 'article:modified_time' || tag === 'dateModified')
        modificado = dataTexto(n.attributes.content ?? '')
    }
    if (n.name === 'time' && !tempo) tempo = dataTexto(n.attributes.datetime ?? conteudo(n))
    if (n.name === 'h1' && !titulo) titulo = limpar(conteudo(n)).slice(0, 240)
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
function selecionar(f: Fonte, texto: string, agora: number, r: Resultado) {
  const lista: Referencia[] = []
  function adicionar(href: string, titulo: string, data: string) {
    if (!relevante(titulo) || lista.length >= 8 || !titulo || titulo.includes('@')) return
    const url = endereco(href, f.url)
    if (!url) return
    if (data && (Date.parse(data) > agora || agora - Date.parse(data) > 31 * dia)) return
    if (f.tipo === 'Pista' || f.grupo === 'Internacional') {
      if (!/\b(?:portugal|portugues\w*|ccdrc|lisboa|lisbon)\b/.test(normalizar(titulo))) return
    }
    if (f.tipo === 'Pista') {
      r.pistas ??= []
      r.pistas.push(
        pistaPublica(
          url,
          data || new Date(agora).toISOString().slice(0, 10),
          'Verificar possível incidente em Portugal · ' + f.nome,
        ),
      )
    } else lista.push({ url, titulo, data, fonte: f })
  }
  if (f.formato === 'RSS') {
    const itens = rss(texto)
    r.lidas = itens.length
    for (const i of itens) {
      const ms = Date.parse(i.pubDate)
      if (!Number.isFinite(ms) || ms > agora || agora - ms > 30 * dia) continue
      adicionar(
        i.link.trim(),
        limpar(i.title),
        new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' }),
      )
    }
  } else if (f.formato === 'Web') {
    const { links } = pagina(texto, true)
    if (!links.length) throw new FalhaResposta('formato')
    r.lidas = links.length
    for (const { href, titulo } of links) adicionar(href, titulo, dataTexto(titulo) || dataTexto(href))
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
export async function observar(
  registos: Registo[],
  anteriores: Map<string, Leitura>,
  agora = Date.now(),
  fontes = fontesAtivas(),
) {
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
  const canaisLidos = await mapear(fontes, async (f) => {
    const r: Resultado = { id: f.id, nome: f.nome, lidas: 0, selecionadas: [], falhou: false }
    let links: Referencia[] = []
    const feed = canais.find((c) => c.url === f.url)
    const chaveCanal = resumo('lista ' + f.id + ' ' + f.url + ' ' + f.formato)
    const cache = anteriores.get(chaveCanal)
    await consultar(
      r,
      'indice',
      destino(
        f.url,
        f.formato === 'RSS' ? 1_500_000 : 3_000_000,
        cache?.dia === hoje ? cache.etag : undefined,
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
          links = selecionar(f, corpo.texto, agora, r)
          // Reutilizar 304 apenas se a lista anterior não deixou artigos por cruzar.
          if (!links.length && corpo.etag)
            leituras.push({ chave: chaveCanal, dia: hoje, etag: corpo.etag, assinatura: '', indice: '' })
        }
      },
    )
    return { r, links }
  })
  const resultados = canaisLidos.map((c) => c.r)
  const porId = new Map(resultados.map((r) => [r.id, r]))
  const candidatos = new Map<string, Referencia>()
  for (const c of canaisLidos) for (const l of c.links) if (!candidatos.has(l.url)) candidatos.set(l.url, l)
  // Reconsulta periódica apenas de fontes conhecidas das versões públicas.
  for (const r of registos) {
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
      if (!f && !extra.has(host)) continue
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
  const pendentes: Referencia[] = []
  function chave(l: Referencia) {
    return resumo(l.fonte.id + ' ' + l.fonte.url + ' ' + l.url)
  }
  function indice(l: Referencia) {
    return resumo(l.titulo + ' ' + l.data)
  }
  for (const l of candidatos.values()) {
    const anterior = anteriores.get(chave(l))
    if (anterior?.dia === hoje && anterior.indice === indice(l)) {
      semPedido(porId.get(l.fonte.id)!, l.url, 'cache')
      if (anterior.evidencia) provas.push(anterior.evidencia)
    } else pendentes.push(l)
  }
  // Primeiro os novos artigos, depois a reconsulta diária de referências já publicadas.
  const prioridade = (l: Referencia) =>
    Number(!anteriores.has(chave(l))) * 2 + Number(l.fonte.tipo === 'Oficial')
  const priorizadas = pendentes.sort((a, b) => prioridade(b) - prioridade(a))
  // Não marcar como lidos os artigos que ficaram por abrir.
  for (const l of priorizadas.slice(24)) {
    const r = porId.get(l.fonte.id)!
    semPedido(r, l.url, 'adiada')
  }
  await mapear(priorizadas.slice(0, 24), async (l) => {
    const r = porId.get(l.fonte.id)!
    const anterior = anteriores.get(chave(l))
    const operacao = l.ficha || ligacoesAtuais.has(l.url) ? 'seguimento' : 'artigo'
    await consultar(
      r,
      operacao,
      destino(l.url, 1_500_000, anterior?.indice === indice(l) ? anterior.etag : undefined),
      (resposta) => {
        if (!resposta && anterior) {
          if (l.fonte.id === 'entidade') r.lidas++
          leituras.push({ ...anterior, dia: hoje, indice: indice(l) })
          if (anterior.evidencia) provas.push(anterior.evidencia)
          return
        }
        const art = pagina(resposta!.texto, false)
        if (art.corpo.length < 50) throw new FalhaResposta('formato')
        const assinatura = resumo(art.corpo)
        const alterado = !!anterior && assinatura !== anterior.assinatura
        const titulo = art.titulo || l.titulo
        const data = (alterado && art.modificado) || art.data || l.data
        const evidencia = prova(
          {
            canal: l.fonte.id,
            nome: l.fonte.nome,
            tipo: l.fonte.tipo,
            url: l.url,
            titulo,
            corpo: art.corpo,
            data,
            ficha: l.ficha,
            alterado,
          },
          registos,
          hoje,
        )
        if (evidencia) provas.push(evidencia)
        else if (
          (!l.ficha || alterado) &&
          relevante(titulo) &&
          (l.fonte.grupo === 'Portugal' ||
            /\b(?:portugal|portugues\w*|ccdrc|cnpd)\b/.test(normalizar(titulo + ' ' + art.corpo)))
        ) {
          r.pistas ??= []
          r.pistas.push(
            pistaPublica(l.url, data || hoje, 'Verificar associação ao registo · ' + l.fonte.nome),
          )
        }
        if (l.fonte.id === 'entidade') r.lidas++
        leituras.push({
          chave: chave(l),
          dia: hoje,
          etag: resposta!.etag,
          assinatura,
          indice: indice(l),
          evidencia,
        })
      },
    )
  })
  const extras = porId.get('entidade')
  const erroExtra = extras?.movimentos?.find((m) => m.estado === 'falha')
  if (extras && !extras.lidas && erroExtra && 'motivo' in erroExtra) {
    extras.falhou = true
    extras.falha = erroExtra.motivo
  }
  const atuais = provas.filter((p) =>
    p.id ? registos.some((r) => r.id === p.id && r.versao === p.versao) : !ligacoesAtuais.has(p.url),
  )
  const revisoes = cruzar(atuais, registos, resultados)
  return { resultados, leituras, revisoes }
}
