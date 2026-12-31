import { createHash } from 'node:crypto'
import { normalizar } from '../data/busqueda.ts'
import { detetarCategorias } from '../data/categorias.ts'
import { contexto, fecha, identificador, validar, type Ficha } from '../data/registro.ts'
import { centimos, chaveProcesso, textoCoima, type Sancao } from '../data/sancoes.ts'
import type { Registo } from './editorial.ts'
import { entidade, orientacao, tipos, type Resultado } from './fontes.ts'
import type { Pista } from './pistas.ts'

export const resumo = (s: string) => createHash('sha256').update(s).digest('hex')
export type Artigo = {
  canal: string
  nome: string
  tipo: string
  url: string
  titulo: string
  corpo: string
  data: string
  // Apenas para reconsultas de ligações originais, nunca fornecido pelo artigo.
  ficha?: string
  alterado?: boolean
  primeiraLeitura?: boolean
}
export type Prova = {
  canal: string
  url: string
  origem: string
  comunicado?: boolean
  data: string
  assinatura: string
  oficial: boolean
  entidade: string
  setor: string
  id?: string
  versao?: number
  dados: string[]
  medidas: string[]
  exposicao: boolean
  detecao?: string
  sancao?: Sancao
}
export type Revisao = {
  id: string
  versao: number
  dados: string[]
  medidas: string[]
  confirmar: boolean
  detecao?: string
  sancao?: Sancao
  provas: Prova[]
}
export const assunto =
  /\b(?:coimas?|sancao|sancoes|decisao sancionatoria|fuga de (?:dados|informacao)|dados (?:pessoais|expostos|roubados|comprometidos|de clientes)|ciberataque|ataque informatico|violacao de dados|incidente de seguranca|acesso (?:indevido|nao autorizado)|ransomware|data breach|data leak|cyberattack|data protection fine)\b/
const duvida =
  /\b(?:nao ocorreu|nao foi confirmad\w*|nao foi detetad\w*|nao foi identificad\w*|nao se verificou|nao se registou|falso alarme|desmente\w*|desmenti\w*|alegad\w*|supost\w*|boato|tentativa|suspeita\w*|simulacro|simulacao|nega\w*|sem (?:indicios|prova\w*|evidencia\w*|confirmacao)|nao (?:ha|se confirm\w*|houve|existem?|confirm\w*|detet\w*|identific\w*|foram expostos|foi possivel confirmar)|poder[aã] ter|tera (?:sido|exposto)|reivindica\w*)\b/
const positivo =
  /\b(?:extracao (?:ilicita |indevida )?de dados|acesso (?:indevido|nao autorizado) (?:a|aos|as) (?:dados|informacao)|fuga de dados|violacao de dados pessoais|divulgacao (?:indevida |ilicita )?de dados|dados (?:pessoais |de clientes )?(?:foram )?(?:expostos|roubados|extraidos|divulgados|copiados|comprometidos)|(?:expoe|expos|divulgou|acedeu a|foram (?:expostos|copiados|extraidos|divulgados|roubados)) (?:os |aos )?(?:dados|informacao))\b/
const medidas = [
  {
    regra:
      /\b(?:notificou|comunicou (?:o caso|o incidente)|participou (?:o caso|o incidente)) (?:a |ao )?(?:cnpd|comissao nacional de protecao de dados)\b/,
    anterior: /\b(?:cnpd|comissao nacional de protecao de dados)\b/,
    texto: 'O incidente foi comunicado à CNPD.',
  },
  {
    regra:
      /\b(?:apresentou queixa(?:-crime)? (?:junto da|a|na)|comunicou (?:o caso|o incidente) a|notificou a) (?:policia judiciaria|pj)\b/,
    anterior: /\b(?:policia judiciaria|pj)\b/,
    texto: 'A Polícia Judiciária foi informada do incidente.',
  },
  {
    regra:
      /\b(?:notificou|comunicou o incidente|participou o caso) (?:o |ao )?(?:cncs|centro nacional de ciberseguranca)\b/,
    anterior: /\b(?:cncs|centro nacional de ciberseguranca)\b/,
    texto: 'O incidente foi comunicado ao Centro Nacional de Cibersegurança.',
  },
  {
    regra: /\bapresentou (?:uma )?queixa-crime\b/,
    anterior: /\bqueixa[ -]crime\b/,
    texto: 'A entidade apresentou queixa-crime.',
  },
  {
    regra: /\breforcou a monitorizacao (?:dos|de|das) (?:seus |suas )?(?:sistemas|redes|acessos)\b/,
    anterior: /\breforc\w*\b.{0,30}\bmonitorizacao\b/,
    texto: 'A entidade reforçou a monitorização dos sistemas.',
  },
  {
    regra: /\b(?:isolou|desativou|desligou) (?:preventivamente )?o servidor (?:afetado|comprometido)\b/,
    anterior:
      /\b(?:isol\w*|desativ\w*|deslig\w*)\b.{0,50}\bservidor\b|\bservidor\b.{0,40}\b(?:isolado|desativado|desligado)/,
    texto: 'O servidor afetado foi isolado ou desligado.',
  },
  {
    regra:
      /\b(?:forcou|impos|obrigou a) (?:a )?(?:reposicao|alteracao|redefinicao) (?:das |de )?(?:palavras-passe|senhas)\b/,
    anterior: /\b(?:reposicao|alteracao|redefinicao)\b.{0,30}\b(?:palavras?-passe|senhas?)\b/,
    texto: 'A entidade exigiu a alteração das palavras-passe.',
  },
]
const incerto =
  /\b(?:nao|sem|exceto|exclui\w*|intact\w*|recomenda\w*|alerta\w*|evit\w*|pode\w*|risco de|preven\w*|eventual|possive\w*)\b/
const limpa = (s: string) => normalizar(s).replace(/\s+/g, ' ')
const nomeBase = (s: string) => identificador(s).replace(/-portugal$/, '')
const igual = (a: string, b: string) => nomeBase(a) === nomeBase(b)
const dominio = (url: string) => new URL(url).hostname.replace(/^www\./, '')
const dia = 86400000
function menciona(texto: string, nome: string) {
  const marca = ' ' + identificadorLongo(texto) + ' '
  const chave = identificadorLongo(nome)
  return chave.length >= 3 && marca.includes(' ' + chave + ' ')
}
function identificadorLongo(s: string) {
  return limpa(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
function mencionaData(texto: string, d?: string) {
  if (!d) return false
  const [a, m, j] = d.split('-')
  const datas = [d, j + '/' + m + '/' + a, j + '-' + m + '-' + a, fecha(d)]
  return datas.some((x) => new RegExp('(?:^|[^0-9])' + x + '(?![0-9])').test(texto))
}

// Sem data explícita, a proximidade temporal por si só não identifica o episódio.
function seguimentoRecente(a: Artigo, r: Registo, texto: string, hoje: string) {
  const intervalo = Date.parse(a.data) - Date.parse(r.trabalho.data)
  return (
    intervalo >= 0 &&
    intervalo <= 7 * dia &&
    Date.parse(hoje) - Date.parse(a.data) <= 30 * dia &&
    menciona(a.titulo, r.trabalho.entidade) &&
    menciona(a.corpo, r.trabalho.entidade) &&
    /\b(?:na sequencia d[oa]|no seguimento d[oa]|na atualizacao sobre [oa]|dias? (?:depois d[oa]|apos [oa])) (?:ciberataque|ataque informatico|incidente de seguranca|fuga de dados|violacao de dados)\b/.test(
      texto,
    ) &&
    !/\b(?:outr[oa]|nov[oa]|segund[oa] (?:ataque|ciberataque|incidente|episodio|fuga|violacao)|anterior|distint[oa]|novamente|passad[oa]|20\d\d|\d{1,2}(?: de |[-/])(?:\d{1,2}|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))\b/.test(
      texto,
    )
  )
}

// Não se associa um montante apenas pelo nome. Exige-se uma única referência e
// a ligação ao processo já registado ou a uma data exata do incidente.
function decisao(a: Artigo, r: Registo, texto: string): Sancao | undefined {
  if (
    !['F23', 'F24'].includes(a.canal) ||
    dominio(a.url) !== 'cnpd.pt' ||
    !a.data ||
    !menciona(texto, r.trabalho.entidade) ||
    duvida.test(texto)
  )
    return
  const antes = r.trabalho.sancao
  if (antes === null || (antes && a.data <= antes.data) || a.data < r.trabalho.data) return
  const refs = new Set(
    [
      ...texto.matchAll(
        /\b(?:processo|deliberacao|decisao|cnpd)\s*(?:n\.?\s*[oº°]?\s*)?(?:cnpd\s*)?(\d{4}\/\d{1,8})\b/g,
      ),
    ].map((m) => m[1]),
  )
  if (refs.size !== 1) return
  const processo = 'CNPD ' + [...refs][0]
  if (
    antes
      ? chaveProcesso(antes) !== 'PT/' + processo.replaceAll(' ', '')
      : !(mencionaData(texto, r.trabalho.incidente) || mencionaData(texto, r.trabalho.data))
  )
    return
  if (
    !/\b(?:dados pessoais|violacao de dados|divulgacao de dados|fuga de dados)\b/.test(texto) ||
    /\b(?:proposta|pode aplicar|intencao|projeto de decisao|ate ao montante|coimas|estimad\w*|nao foi aplicada|nao aplicou|indemnizac\w*|resgate)\b/.test(
      texto,
    )
  )
    return
  const anulada = /\b(?:anulou a coima|coima (?:foi )?anulada)\b/.test(texto)
  const recurso = /\b(?:impugnou a coima|coima (?:foi )?impugnada|recorreu da decisao)\b/.test(texto)
  const aplicada =
    /\b(?:aplicou|aplica|aplicada|reduziu|reduzida|condenou)\b.{0,80}\bcoima\b|\bcoima (?:foi )?(?:reduzida|aplicada)\b/.test(
      texto,
    )
  if ((!anulada && !recurso && !aplicada) || (anulada && recurso)) return
  let valor = ''
  if (!anulada) {
    const quantias = [
      ...texto.matchAll(/(?:^|[^\d.,])(\d{1,3}(?:[. ]\d{3})+|\d+)(,\d{1,2})?\s*(?:€|euros?\b|eur\b)/g),
    ]
    const m = texto.match(
      /\bcoima (?:foi |aplicada |reduzida )*(?:no (?:montante|valor) de |de |para )(\d{1,3}(?:[. ]\d{3})+|\d+)(,\d{1,2})?\s*(?:€|euros?\b|eur\b)/,
    )
    if (!m || quantias.length !== 1) return
    valor = m[1].replace(/[. ]/g, '') + (m[2] ?? '')
    if (!centimos(valor)) return
  }
  const estado = anulada ? 'anulada' : recurso ? 'impugnada' : 'aplicada'
  if (antes && antes.estado === estado && (anulada || centimos(antes.valor) === centimos(valor))) return
  return {
    estado,
    ambito: 'PT',
    processo,
    autoridade: 'Comissão Nacional de Proteção de Dados',
    data: a.data,
    valor,
    fonte: a.url,
    acompanhamento: antes?.fonte ?? '',
    nota:
      'A CNPD comunicou a decisão relativa ao incidente de ' +
      r.trabalho.entidade +
      ' no processo ' +
      processo +
      '.',
  }
}

// Só aceitar datas completas atribuídas à deteção deste incidente. A análise
// semântica pode excluir a data, nunca inventar uma diferente.
function dataDetecao(frases: string[], divulgacao: string, r?: Registo) {
  const antes = r && contexto(r.trabalho)
  if (antes?.detecao) return
  const meses =
    'janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ')
  const datas = new Set<string>()
  for (const frase of frases) {
    for (const m of frase.matchAll(
      /\b(?:detetou (?:o |um )?(?:incidente|ataque|acesso indevido)|(?:incidente|ataque|acesso indevido) (?:foi )?detetado) (?:em |a |no dia )(?:(\d{4}-\d\d-\d\d)|(\d{1,2}) de ([a-z]+) de (\d{4}))\b/g,
    )) {
      const d =
        m[1] || [m[4], String(meses.indexOf(m[3]) + 1).padStart(2, '0'), m[2].padStart(2, '0')].join('-')
      if (
        !Number.isFinite(Date.parse(d)) ||
        new Date(d).toISOString().slice(0, 10) !== d ||
        d > divulgacao ||
        d < (antes?.incidente || '2020-01-01')
      )
        return
      datas.add(d)
    }
  }
  if (datas.size === 1) return [...datas][0]
}

export function pistaPublica(url: string, data: string, titulo: string): Pista {
  return { id: 'pt-' + resumo(url).slice(0, 32), fonte: url, data, titulo }
}
// O silêncio da fonte não é uma conclusão negativa. Só aceitar uma afirmação
// explícita sobre os dados pessoais, sem alegações ou sinais em sentido contrário.
const negativa =
  /\b(?:nao (?:identificou|detetou|encontrou|ha|existem|foram (?:identificad[oa]s|detetad[oa]s|encontrad[oa]s))|sem) (?:quaisquer )?(?:evidencias?|indicios?|provas?) de (?:acessos? (?:indevidos?|nao autorizados?) (?:a|aos)|(?:fuga|exposicao|extracao|divulgacao|violacao) de) dados pessoais\b/
export function semEvidencia(a: Artigo, registos: Registo[]) {
  if (a.ficha || !['Oficial', 'Imprensa'].includes(a.tipo) || a.titulo.includes('?')) return false
  const corpo = limpa(a.corpo)
  if (!negativa.test(corpo)) return false
  const resto = limpa(a.titulo + ' . ' + corpo.replace(negativa, ' '))
  if (
    positivo.test(resto) ||
    duvida.test(resto) ||
    /\b(?:mas|porem|contudo|todavia|apesar|contrari\w*|alegacao|alegacoes|extorsao|reivindic\w*|ameac\w*|coima\w*|sancao|investigacao em curso|nao exclui|nao descarta|exfiltr\w*|vazamento|dados pessoais|fuga de dados|expost[oa]s?|roubad[oa]s?|extraid[oa]s?|publicaram|leak\w*|ransomware)\b/.test(
      resto,
    )
  )
    return false
  // Uma retificação ou desmentido sobre um caso conhecido requer revisão.
  return !registos.some((r) => r.trabalho.fontes.includes(a.url) || menciona(resto, r.trabalho.entidade))
}
export function prova(a: Artigo, registos: Registo[], hoje: string): Prova | undefined {
  const texto = limpa(a.titulo + ' . ' + a.corpo)
  if (
    !['Oficial', 'Imprensa'].includes(a.tipo) ||
    !a.data ||
    a.data > hoje ||
    a.data < '2020-01-01' ||
    !assunto.test(texto) ||
    duvida.test(texto) ||
    /\b(?:portugal|portugues\w*)\b[^.!?;]{0,40}\bnao (?:foram|estao|ha|sofreu|foi)\b|\b(?:nao (?:afet\w+|abrange\w*|ating\w+)|sem impacto|exclui\w*)\b[^.!?;]{0,60}\b(?:portugal|portugues\w*)\b/.test(
      texto,
    ) ||
    a.titulo.includes('?')
  )
    return
  if (
    /\b(?:nao|nunca|sem)\b[^.!?;]{0,60}\b(?:notificou|comunicou|participou|exposicao|fuga de dados|aplica\w*|anula\w*|coima|confirm\w*)\b/.test(
      texto,
    )
  )
    return
  const oficial = a.tipo === 'Oficial'
  const coima = /\bcoimas?\b/.test(texto)
  // Reutilizar o reconhecedor de marcas e de entidades públicas. A forma
  // «empresa portuguesa X» também identifica a organização, se constar do título.
  const inferida = entidade(
    a.titulo,
    texto.replace(/\b(empresa|companhia|operadora|seguradora|instituicao) portuguesa\b/g, 'portuguesa $1'),
    { nome: a.nome },
  )
  const ligadas = registos.filter((r) => r.id === a.ficha || r.trabalho.fontes.includes(a.url))
  const candidatas = registos.filter(
    (r) =>
      menciona(a.titulo, r.trabalho.entidade) ||
      (inferida && igual(r.trabalho.entidade, inferida[0])) ||
      menciona(a.corpo, r.trabalho.entidade),
  )
  // Uma referência que mencione organizações distintas não permite atribuir os mesmos dados a todas.
  if (new Set([...ligadas, ...candidatas].map((r) => nomeBase(r.trabalho.entidade))).size > 1) return
  const possiveis = ligadas.length ? ligadas : candidatas
  const exatas = possiveis.filter(
    (r) =>
      mencionaData(texto, r.trabalho.incidente) ||
      mencionaData(texto, r.trabalho.data) ||
      (r.trabalho.sancao && texto.includes(limpa(r.trabalho.sancao.processo))),
  )
  const r = possiveis.length === 1 ? possiveis[0] : exatas.length === 1 ? exatas[0] : undefined
  // Uma alegação em investigação requer avaliação humana antes de alterar os totais públicos.
  if (r?.trabalho.emInvestigacao) return
  if (!r && (possiveis.length || !inferida || coima || Date.parse(hoje) - Date.parse(a.data) > 7 * dia))
    return
  if (
    r &&
    ((inferida && !igual(inferida[0], r.trabalho.entidade)) ||
      !r.publicada ||
      !['Publicada', 'Por validar'].includes(r.estado))
  )
    return
  const nome = r?.trabalho.entidade ?? inferida![0]
  if (!coima && !assunto.test(limpa(a.corpo))) return
  if (!menciona(texto, nome) && !(inferida && igual(nome, inferida[0]))) return
  if (!r && (!menciona(a.corpo, nome) || !/^[\p{L}\p{N} .&’'·-]{3,100}$/u.test(nome))) return
  if (!r && !oficial && !/\b(?:confirma|confirmou|reconheceu|comunicou|notificou|admitiu)\b/.test(texto))
    return
  const sancao = coima && r && oficial ? decisao(a, r, texto) : undefined
  if (coima && !sancao) return
  if (r && !sancao) {
    if (!oficial && !ligadas.length && !inferida && !menciona(a.titulo, nome)) return
    if (!ligadas.length && !exatas.length && !seguimentoRecente(a, r, texto, hoje)) return
    // Uma fonte descoberta tarde pode ser anterior à validação. Para a
    // imprensa, cruzar() exige ainda outra origem independente por facto.
    const novaFonte = a.primeiraLeitura && !ligadas.length && exatas.length === 1
    if (a.data < r.trabalho.data || (!novaFonte && !a.alterado && a.data < r.atualizada.slice(0, 10))) return
  }
  const frases = limpa(a.corpo)
    .split(/[.!?;\n]/)
    .filter((t) => t.length < 950 && !incerto.test(t))
  const exposicao =
    frases.some((t) => positivo.test(t)) &&
    /\b(?:dados pessoais|dados (?:dos? |das? |de )?(?:clientes|utilizadores|trabalhadores|alunos|utentes|passageiros|contribuintes)|informacao (?:pessoal|de clientes))\b/.test(
      texto,
    )
  const anteriores = r ? limpa(r.trabalho.factos + ' ' + (r.trabalho.resposta ?? '')) : ''
  const resposta =
    (r || exposicao) && !sancao && !r?.trabalho.emInvestigacao
      ? medidas
          .filter(
            (m) =>
              !m.anterior.test(anteriores) &&
              frases.some((t) => m.regra.test(t) && (oficial || menciona(t, nome))),
          )
          .map((m) => m.texto)
      : []
  const detecao =
    oficial && (r || exposicao) && !sancao ? dataDetecao(frases, r?.trabalho.data ?? a.data, r) : undefined
  if (!sancao && !exposicao && !resposta.length && !detecao) return
  const afetados = frases
    .filter(
      (t) =>
        positivo.test(t) ||
        /\b(?:dados (?:afetados|expostos|em causa) (?:incluem|sao)|foram (?:expostos|divulgados|extraidos)|entre os dados (?:estao|encontram-se))\b/.test(
          t,
        ),
    )
    .join('. ')
  const dados = sancao
    ? []
    : [
        ...new Set([
          ...tipos.filter(([re]) => re.test(afetados)).map(([, d]) => d),
          ...detetarCategorias(afetados),
        ]),
      ]
  const origem = /\blusa\b/.test(texto) ? 'lusa' : /\breuters\b/.test(texto) ? 'reuters' : dominio(a.url)
  return {
    canal: a.canal,
    url: a.url,
    data: a.data,
    origem,
    comunicado: /\bcomunicado\b/.test(texto),
    assinatura: resumo(identificadorLongo(a.corpo).slice(0, 420)),
    oficial,
    entidade: nome,
    setor: r?.trabalho.setor ?? inferida![1],
    id: r?.id,
    versao: r?.versao,
    dados,
    medidas: resposta,
    detecao,
    exposicao: exposicao && !sancao,
    sancao,
  }
}

// A mesma agência, o mesmo texto ou várias ligações do mesmo órgão contam uma vez.
export function suficiente(grupo: Prova[]) {
  return (
    grupo.some((p) => p.oficial) ||
    grupo.some((p) =>
      grupo.some(
        (q) =>
          p.origem !== q.origem &&
          !(p.comunicado && q.comunicado) &&
          p.assinatura !== q.assinatura &&
          dominio(p.url) !== dominio(q.url) &&
          Math.abs(Date.parse(p.data) - Date.parse(q.data)) <= 3 * dia,
      ),
    )
  )
}
export function cruzar(
  provas: Prova[],
  registos: Registo[],
  resultados: Resultado[],
  semNovidade?: Set<string>,
) {
  const revisoes: Revisao[] = []
  const canais = new Map(resultados.map((r) => [r.id, r]))
  const grupos = Map.groupBy(provas, (p) => p.id ?? 'nova:' + nomeBase(p.entidade))
  for (const grupo of grupos.values()) {
    const ps = grupo.sort((a, b) => a.data.localeCompare(b.data))
    const p = ps[0]
    const canal = canais.get(p.canal)
    const anterior = registos.find((r) => r.id === p.id)
    const pista = (itens: Prova[] = ps) => {
      for (const q of itens) {
        const c = canais.get(q.canal)
        if (!c || semNovidade?.has(q.url) || c.pistas?.some((x) => x.fonte === q.url)) continue
        c.pistas ??= []
        c.pistas.push(
          pistaPublica(q.url, q.data, 'Confirmar a fonte e a ligação ao incidente de ' + q.entidade),
        )
      }
    }
    if (
      !canal ||
      (p.id &&
        (!anterior?.publicada ||
          anterior.trabalho.emInvestigacao ||
          !['Publicada', 'Por validar'].includes(anterior.estado) ||
          ps.some((q) => q.versao !== anterior.versao)))
    ) {
      pista()
      continue
    }
    if (anterior) {
      // Uma referência redundante não reabre a revisão. Uma categoria nova
      // sem confirmação independente continua pendente, mesmo dentro do grupo.
      const repetidas = ps.filter(
        (q) =>
          q.exposicao &&
          !q.sancao &&
          !q.detecao &&
          !q.medidas.length &&
          (anterior.trabalho.certeza === 'Exposição confirmada' ||
            (!q.oficial && anterior.trabalho.certeza === 'Alcance em análise')) &&
          q.dados.every((d) => anterior.trabalho.dados.some((v) => limpa(v) === limpa(d))),
      )
      for (const q of repetidas) semNovidade?.add(q.url)
      if (repetidas.length === ps.length) continue
    }
    const incidentes = ps.filter((x) => x.exposicao)
    const oficiais = incidentes.filter((x) => x.oficial)
    const itens = oficiais.length ? oficiais : incidentes
    const dados = [...new Set(itens.flatMap((x) => x.dados))].filter((d) =>
      suficiente(itens.filter((x) => x.dados.includes(d))),
    )
    const medidas = [...new Set(ps.flatMap((x) => x.medidas))].filter((m) =>
      suficiente(ps.filter((x) => x.medidas.includes(m))),
    )
    const datas = new Set(ps.flatMap((x) => (x.detecao ? [x.detecao] : [])))
    const detecao = [...datas][0]
    const decisoes = ps.filter((x) => x.sancao)
    const sancao = decisoes.length === 1 ? decisoes[0].sancao : undefined
    if (
      datas.size > 1 ||
      decisoes.length > 1 ||
      (!suficiente(incidentes) && !sancao && !medidas.length && !detecao)
    ) {
      pista()
      continue
    }
    if (anterior) {
      const novos = dados.filter((d) => !anterior.trabalho.dados.some((v) => limpa(v) === limpa(d)))
      const confirmar = oficiais.length > 0 && anterior.trabalho.certeza !== 'Exposição confirmada'
      if (!novos.length && !confirmar && !sancao && !medidas.length && !detecao) {
        pista()
        continue
      }
      const usadas = ps.filter(
        (q) =>
          q.sancao ||
          q.detecao ||
          q.medidas.some((m) => medidas.includes(m)) ||
          (confirmar && q.oficial) ||
          novos.some((d) => q.dados.includes(d)),
      )
      pista(ps.filter((q) => !usadas.includes(q)))
      if (
        new Set([...anterior.trabalho.fontes, ...usadas.map((q) => q.url)]).size > 8 ||
        (sancao &&
          registos.some(
            (b) =>
              b.id !== p.id &&
              b.trabalho.sancao &&
              chaveProcesso(b.trabalho.sancao) === chaveProcesso(sancao),
          ))
      ) {
        pista()
        continue
      }
      revisoes.push({
        id: anterior.id,
        versao: anterior.versao,
        dados: novos,
        medidas,
        detecao,
        confirmar,
        sancao,
        provas: usadas,
      })
      continue
    }
    if (
      !suficiente(incidentes) ||
      ps.length > 8 ||
      ps.some((q) => q.setor !== p.setor || Date.parse(q.data) - Date.parse(p.data) > 3 * dia)
    ) {
      pista()
      continue
    }
    const categorias = dados.length ? dados : ['Dados por especificar']
    const nova: Ficha = {
      entidade: p.entidade,
      setor: p.setor,
      data: p.data,
      titulo: 'Exposição de dados pessoais · ' + p.entidade,
      ...(detecao && detecao <= p.data ? { detecao } : {}),
      ...(medidas.length ? { resposta: medidas.join(' ') } : {}),
      dados: categorias,
      certeza: oficiais.length ? 'Exposição confirmada' : 'Alcance em análise',
      factos:
        (oficiais.length ? 'Uma comunicação oficial indica' : 'As fontes jornalísticas indicam') +
        ' que houve exposição de dados pessoais num incidente que envolve ' +
        p.entidade +
        '.' +
        (dados.length
          ? ' As categorias identificadas incluem ' + new Intl.ListFormat('pt-PT').format(dados) + '.'
          : ''),
      impacto: 'A informação disponível ainda não permite estabelecer o impacto em cada pessoa.',
      fontes: [...new Set(ps.map((q) => q.url))],
      ...orientacao(categorias, false, p.setor),
    }
    try {
      validar(nova)
      canal.selecionadas.push(nova)
    } catch {
      pista()
    }
  }
  return revisoes
}

export function enriquecer(f: Ficha, rev: Revisao, dia: string): Ficha {
  const alteracoes: string[] = []
  if (rev.confirmar) alteracoes.push('Uma fonte oficial confirmou a exposição de dados pessoais.')
  if (rev.dados.length)
    alteracoes.push(
      'As novas informações indicam que também foram afetados estes dados — ' + rev.dados.join(', ') + '.',
    )
  if (rev.detecao) alteracoes.push('O incidente foi detetado em ' + fecha(rev.detecao) + '.')
  alteracoes.push(...rev.medidas)
  if (rev.sancao) alteracoes.push(textoCoima(rev.sancao) + ' (' + rev.sancao.processo + ').')
  const nova = {
    ...f,
    dados: [
      ...new Set([
        ...f.dados.filter((d) => d !== 'Dados por especificar' || !rev.dados.length),
        ...rev.dados,
      ]),
    ],
    fontes: [...new Set([...f.fontes, ...rev.provas.map((p) => p.url)])],
    factos: 'Atualização de ' + fecha(dia) + '. ' + alteracoes.join(' ') + '\n\n' + f.factos,
  }
  if (rev.detecao) nova.detecao = rev.detecao
  if (rev.confirmar) nova.certeza = 'Exposição confirmada'
  if (rev.medidas.length) nova.resposta = [rev.medidas.join(' '), f.resposta].filter(Boolean).join('\n')
  if (rev.sancao) nova.sancao = rev.sancao
  validar(nova)
  return nova
}
