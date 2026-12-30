import { parse, walkSync, type Node } from 'ultrahtml'
import { decodeHTML } from 'entities'
import catalogo from '../../docs/brechas-pt-fontes.json' with { type: 'json' }
import { fonteHoraria } from '../data/pesquisa.ts'
import { normalizar } from '../data/busqueda.ts'
import { consultar, FalhaResposta, semPedido } from './ligacoes.ts'
import { analisar, canais, rss, type Resultado } from './fontes.ts'
import { assunto, cruzar, pistaPublica, prova, resumo, type Prova } from './provas.ts'
import { avaliar, confirmarCampos, type Candidato } from './inteligencia.ts'
import type { Registo } from './editorial.ts'

export type Fonte = (typeof catalogo.fontes)[number]
type Referencia = { url: string; titulo: string; data: string; fonte: Fonte; ficha?: string }
export type Espera = { canal: string; url: string; data: string; chave: string; desde: number }
export type Leitura = {
  chave: string
  dia: string
  etag?: string
  assinatura: string
  indice: string
  evidencia?: Prova
  triagem?: 'pendente' | 'concluida'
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
const maxArtigos = 96
function selecionar(f: Fonte, texto: string, agora: number, r: Resultado) {
  const lista: Referencia[] = []
  function adicionar(href: string, titulo: string, data: string) {
    if (!titulo || titulo.includes('@') || !relevante(titulo)) return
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
  opcoes: { manual?: boolean; fila?: Espera[]; ia?: { token?: string } } = {},
) {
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
  const pendentes: Referencia[] = []
  function chave(l: Referencia) {
    return resumo(l.fonte.id + ' ' + l.fonte.url + ' ' + l.url)
  }
  function indice(l: Referencia) {
    return resumo(l.titulo + ' ' + l.data)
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
      !['Web', 'RSS'].includes(fonte.formato) ||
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
    const p = anterior.evidencia
    return (
      (!opcoes.ia || anterior.triagem === 'concluida') &&
      anterior.indice === indice(l) &&
      (!p ||
        (p.id ? registos.some((r) => r.id === p.id && r.versao === p.versao) : !ligacoesAtuais.has(l.url)))
    )
  }
  for (const l of candidatos.values()) {
    const anterior = anteriores.get(chave(l))
    if (
      anterior?.dia === hoje &&
      reutilizavel(l, anterior) &&
      !((opcoes.manual || opcoes.ia) && ligacoesAtuais.has(l.url))
    ) {
      semPedido(porId.get(l.fonte.id)!, l.url, 'cache')
      if (anterior.evidencia) provas.push(anterior.evidencia)
    } else pendentes.push(l)
  }
  // Alternar domínios antes de limitar o lote. Dentro de cada domínio,
  // retomar o que ficou por abrir e deixar as releituras do dia para o fim.
  function prioridade(l: Referencia) {
    const espera = adiadas.get(origem(l))
    if (espera) return (espera.desde - agora) / dia - 1
    const anterior = anteriores.get(chave(l))
    if (!anterior || !reutilizavel(l, anterior)) return 0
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
    if (fila.length >= 2 * maxArtigos || l.ficha || ligacoesAtuais.has(l.url)) return
    const id = origem(l)
    fila.push(adiadas.get(id) ?? { canal: l.fonte.id, url: l.url, data: l.data, chave: id, desde: agora })
  }
  function adiar(l: Referencia) {
    semPedido(porId.get(l.fonte.id)!, l.url, 'adiada')
    guardar(l)
  }
  for (const l of priorizadas.slice(maxArtigos)) adiar(l)
  // Um pedido de artigo de cada vez por domínio, até oito domínios em paralelo.
  const lotes = Map.groupBy(priorizadas.slice(0, maxArtigos), dominio)
  const limitados = new Set(
    resultados.flatMap((r) =>
      (r.movimentos ?? []).filter((m) => 'status' in m && m.status === 429).map((m) => m.dominio),
    ),
  )
  await mapear([...lotes.values()], async (lote) => {
    for (const l of lote) {
      if (limite.aborted || performance.now() - inicio >= 58_000 || limitados.has(dominio(l))) adiar(l)
      else await ler(l)
    }
  })
  async function ler(l: Referencia) {
    const r = porId.get(l.fonte.id)!
    const anterior = anteriores.get(chave(l))
    const operacao = l.ficha || ligacoesAtuais.has(l.url) ? 'seguimento' : 'artigo'
    const retomar = adiadas.has(origem(l))
    if (retomar && r.falhou) return adiar(l)
    const etag = anterior && reutilizavel(l, anterior) ? anterior.etag : undefined
    let concluido = false
    await consultar(r, operacao, destino(l.url, 1_500_000, etag), (resposta) => {
      if (!resposta && anterior && etag) {
        concluido = true
        if (l.fonte.id === 'entidade') r.lidas++
        leituras.push({ ...anterior, dia: hoje, indice: indice(l) })
        if (anterior.evidencia) provas.push(anterior.evidencia)
        return
      }
      if (!resposta) throw new FalhaResposta('formato')
      const art = pagina(resposta.texto, false)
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
        primeiraLeitura: !anterior || !!anterior.primeiraPendente,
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
        if (anterior.evidencia) provas.push(anterior.evidencia)
        return
      }
      const evidencia = prova(artigo, registos, hoje)
      const pista =
        (!l.ficha || alterado || (anterior?.metadados && !mesmosMetadados)) &&
        (relevante(titulo) || (l.ficha && relevante(art.corpo))) &&
        (l.fonte.grupo === 'Portugal' ||
          /\b(?:portugal|portugues\w*|ccdrc|cnpd)\b/.test(normalizar(titulo + ' ' + art.corpo)))
      if (opcoes.ia && (evidencia || pista) && ['Oficial', 'Imprensa'].includes(artigo.tipo)) {
        analises.push({ artigo, evidencia, leitura, referencia: l, canal: r })
      } else if (evidencia && !opcoes.ia) {
        leitura.evidencia = evidencia
        provas.push(evidencia)
      } else if (pista) {
        r.pistas ??= []
        r.pistas.push(pistaPublica(l.url, data || hoje, 'Verificar associação ao registo · ' + l.fonte.nome))
      }
    })
    const ultima = r.movimentos?.at(-1)
    if (ultima && 'status' in ultima && ultima.status === 429) limitados.add(dominio(l))
    if (!concluido && (retomar || limitados.has(dominio(l)))) guardar(l)
  }
  const extras = porId.get('entidade')
  const erroExtra = extras?.movimentos?.find((m) => m.estado === 'falha')
  if (extras && !extras.lidas && erroExtra && 'motivo' in erroExtra) {
    extras.falhou = true
    extras.falha = erroExtra.motivo
  }
  // Primeiro os seguimentos identificados e as provas oficiais. O modelo não
  // recebe o estado da base, endereços, rascunhos nem o texto de fichas.
  const prioridadeIA = (a: Candidato) =>
    Number(!!a.evidencia) * 4 + Number(!!a.evidencia?.id) * 2 + Number(a.artigo.tipo === 'Oficial')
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
      leitura.triagem = 'pendente'
      leitura.alteracaoPendente = artigo.alterado
      leitura.primeiraPendente = artigo.primeiraLeitura
      guardar(referencia)
      continue
    }
    const p = confirmarCampos(a.evidencia, decisao)
    if (p) {
      leitura.evidencia = p
      provas.push(p)
    } else if (decisao.decision !== 'irrelevant' || a.evidencia) {
      canal.pistas ??= []
      canal.pistas.push(
        pistaPublica(artigo.url, artigo.data || hoje, 'Verificar associação ao registo · ' + artigo.nome),
      )
    }
  }
  const atuais = provas.filter((p) =>
    p.id ? registos.some((r) => r.id === p.id && r.versao === p.versao) : !ligacoesAtuais.has(p.url),
  )
  const revisoes = cruzar(atuais, registos, resultados)
  return { resultados, leituras, revisoes, fila, ...(opcoes.ia ? { ia } : {}) }
}
