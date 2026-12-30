import { detetarCategorias } from '../data/categorias.ts'
import sax from 'sax'
import { canaisPistas, analisarPistas, type GrupoPistas, type Pista } from './pistas.ts'
import { normalizar } from '../data/busqueda.ts'
import { hoje, fecha, validar, type Ficha } from '../data/registro.ts'

// Adaptadores de feeds conhecidos. A consulta de artigos é limitada em observacao.ts.
export const canais = [
  { nome: 'RTP País', url: 'https://www.rtp.pt/noticias/rss/pais', prefixo: '/noticias/pais/' },
  { nome: 'RTP Economia', url: 'https://www.rtp.pt/noticias/rss/economia', prefixo: '/noticias/economia/' },
  { nome: 'ECO', url: 'https://eco.sapo.pt/topico/ciberseguranca/feed/', prefixo: '/20' },
  { nome: 'Pplware · Ciberataques', url: 'https://pplware.sapo.pt/tag/ciberataque/feed/', prefixo: '/' },
  { nome: 'Pplware · Fugas', url: 'https://pplware.sapo.pt/tag/fuga-de-dados/feed/', prefixo: '/' },
  { nome: 'SAPO TEK', url: 'https://tek.sapo.pt/feed/', prefixo: '/' },
  { nome: 'Have I Been Pwned', url: 'https://haveibeenpwned.com/api/v3/breaches', prefixo: '' },
  {
    nome: 'Cidadãos pela Cibersegurança',
    url: 'https://cidadaospelaciberseguranca.com/feed/',
    prefixo: '/20',
  },
  { nome: 'Cibersegurança.pt', url: 'https://www.ciberseguranca.pt/feed/', prefixo: '/' },
  {
    nome: 'ECO · Proteção de dados',
    url: 'https://eco.sapo.pt/topico/protecao-de-dados/feed/',
    prefixo: '/20',
  },
  { nome: 'TugaTech', url: 'https://tugatech.com.pt/feed/', prefixo: '/t' },
  ...canaisPistas,
] as const
type Canal = (typeof canais)[number]
type Item = { comments: string; title: string; link: string; description: string; pubDate: string }
export type Falha = 'rede' | 'tempo_limite' | 'tamanho' | 'formato' | `http_${number}`
export class FalhaResposta extends Error {
  motivo: Falha
  constructor(motivo: Falha) {
    super(motivo)
    this.motivo = motivo
  }
}
export interface Resultado {
  id?: string
  inalterada?: boolean
  incompletas?: number
  nome: string
  lidas: number
  selecionadas: Ficha[]
  falhou: boolean
  falha?: Falha
  pistas?: Pista[]
  estrangeiras?: string[]
}

export async function descarregar(url: string, max: number, signal: AbortSignal, etag?: string) {
  const resposta = await fetch(url, {
    headers: {
      'User-Agent': 'BrechasPT/1.0 (+https://brechas-pt.vercel.app/criterios)',
      ...(etag ? { 'If-None-Match': etag } : {}),
    },
    signal,
    redirect: 'error',
    cache: 'no-store',
  })
  if (etag && resposta.status === 304) return null
  const formato = resposta.headers.get('content-type')?.split(';')[0]
  if (formato && !/^(?:text\/(?:html|plain|xml)|application\/(?:[a-z0-9.+-]*xml|json))$/i.test(formato)) {
    await resposta.body?.cancel()
    throw new FalhaResposta('formato')
  }
  if (!resposta.ok || !resposta.body || Number(resposta.headers.get('content-length')) > max) {
    await resposta.body?.cancel()
    throw new FalhaResposta(!resposta.ok ? `http_${resposta.status}` : !resposta.body ? 'formato' : 'tamanho')
  }
  const leitor = resposta.body.getReader()
  const blocos: Uint8Array[] = []
  let bytes = 0
  while (true) {
    const { value, done } = await leitor.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > max) {
      await leitor.cancel()
      throw new FalhaResposta('tamanho')
    }
    blocos.push(value)
  }
  const tag = resposta.headers.get('etag')
  return { texto: Buffer.concat(blocos).toString('utf8'), etag: tag && tag.length < 250 ? tag : undefined }
}

export function rss(xml: string, limite = 250) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('RSS com declaração externa')
  const p = sax.parser(true)
  const lista: Item[] = []
  const pilha: string[] = []
  let atual: Item | undefined
  let canal = false
  p.onopentag = (tag) => {
    pilha.push(tag.name)
    if (pilha.length > 32) throw Error('RSS demasiado profundo')
    if (pilha.join('/') === 'rss/channel') canal = true
    if (pilha.join('/') === 'rss/channel/item')
      atual = { comments: '', title: '', link: '', description: '', pubDate: '' }
  }
  p.ontext = p.oncdata = (texto) => {
    const k = pilha[3]
    if (
      atual &&
      pilha.length === 4 &&
      (k === 'title' || k === 'description' || k === 'pubDate' || k === 'link' || k === 'comments')
    )
      atual[k] = (atual[k] + texto).slice(0, 4000)
  }
  p.onclosetag = (nome) => {
    if (atual && nome === 'item' && pilha.length === 3) {
      if (lista.length < limite) lista.push(atual)
      atual = undefined
    }
    pilha.pop()
  }
  p.write(xml).close()
  if (!canal) throw Error('Resposta sem RSS')
  return lista
}

// O título tem de identificar a entidade. Marcas internacionais exigem um nexo local explícito.
const locais: [RegExp, string, string][] = [
  [/\b(automovel online)\b/, 'IRN · Automóvel Online', 'Administração pública'],
  [/\bcredibom\b/, 'Credibom', 'Finanças'],
  [/\bdominios\.pt\b/, 'Dominios.pt', 'Tecnologia'],
  [/\buniversidade da madeira\b/, 'Universidade da Madeira', 'Educação'],
  [/\bepal\b/, 'EPAL', 'Água e ambiente'],
  [/\bworten\b/, 'Worten', 'Retalho'],
  [/\bctt\b/, 'CTT', 'Logística'],
  [/\btap(?: air portugal)?\b/, 'TAP Air Portugal', 'Transportes'],
  [/\b(cgd|caixa geral de depositos)\b/, 'Caixa Geral de Depósitos', 'Finanças'],
  [/\b(millennium bcp|bcp)\b/, 'Millennium bcp', 'Finanças'],
  [/\bnovo ?banco\b/, 'novobanco', 'Finanças'],
  [/\bbanco de portugal\b/, 'Banco de Portugal', 'Finanças'],
  [/\bfidelidade\b/, 'Fidelidade', 'Seguros'],
  [/\b(meo|altice portugal)\b/, 'MEO', 'Telecomunicações'],
  [/\bvodafone portugal\b/, 'Vodafone Portugal', 'Telecomunicações'],
  [/\bautoridade tributaria\b/, 'Autoridade Tributária', 'Administração pública'],
  [/\bseguranca social\b/, 'Segurança Social', 'Administração pública'],
  [/\b(sns 24|sns24)\b/, 'SNS 24', 'Saúde'],
  [/\bsmas (?:de )?sintra\b/, 'SMAS de Sintra', 'Água e ambiente'],
  [/\bvimagua\b/, 'Vimágua', 'Água e ambiente'],
  [/\bmetro mondego\b/, 'Metro Mondego', 'Transportes'],
  [/\bsesaram\b/, 'SESARAM', 'Saúde'],
  [/\buniversidade de aveiro\b/, 'Universidade de Aveiro', 'Educação'],
  [/\badene\b/, 'ADENE', 'Energia'],
  [/\brepsol portugal\b/, 'Repsol Portugal', 'Energia'],
  [/\bvorwerk portugal\b/, 'Vorwerk Portugal', 'Retalho'],
  [/\bcinel\b/, 'CINEL', 'Educação'],
  [/\bimpresa\b/, 'Impresa', 'Comunicação social'],
  [/\bcontinente online\b/, 'Continente Online', 'Retalho'],
  [/\bsonae\b/, 'Sonae', 'Retalho'],
  [/\binfraestruturas de portugal\b/, 'Infraestruturas de Portugal', 'Transportes'],
]
export function entidade(titulo: string, texto: string, canal: { nome: string }) {
  const t = normalizar(titulo)
  const conhecidas = locais.filter(([padrao]) => padrao.test(t))
  if (conhecidas.length > 1) return
  if (conhecidas.length) return [conhecidas[0][1], conhecidas[0][2]]
  const pt =
    /\b(portugal|portugues(?:a|es|as)?|lisboa|porto|coimbra|braga|aveiro|madeira|acores|algarve)\b/.test(
      texto,
    )
  if (pt && /\bgo ?fit\b/.test(t)) return ['GoFit', 'Desporto']
  if (pt && /\bikea\b/.test(t)) return ['IKEA', 'Retalho']
  if (pt && /\bvodafone\b/.test(t)) return ['Vodafone', 'Telecomunicações']
  if (pt || canal.nome === 'RTP País') {
    const m = titulo.match(
      /(?:Câmara (?:Municipal )?|Município |Universidade |Instituto Politécnico |Hospital |Unidade Local de Saúde )(?:de |do |da |dos |das )?\p{Lu}[\p{L}-]+(?: (?:d[aoe]s? )?\p{Lu}[\p{L}-]+){0,4}/u,
    )
    if (m)
      return [
        m[0],
        /Universidade|Politécnico/.test(m[0])
          ? 'Educação'
          : /Hospital|Saúde/.test(m[0])
            ? 'Saúde'
            : 'Administração pública',
      ]
    const nome = titulo.match(
      /^(?:[AaOo] )?([A-ZÁÉÍÓÚ][\p{L}\d&.-]+(?: [A-ZÁÉÍÓÚ][\p{L}\d&.-]+){0,3}) (?:confirma |foi alvo de |comunica |sofreu |sofre |reconhece )/u,
    )?.[1]
    if (
      nome &&
      !/^(?:Governo|PJ|Polícia|CNCS|CNPD|Autoridades|Ministro|Presidente|Procuradoria|Especialista|Investigador)\b/.test(
        nome,
      ) &&
      ['empresa', 'instituicao', 'companhia', 'operadora', 'banco', 'seguradora', 'grupo empresarial'].some(
        (tipo) => texto.includes(tipo + ' ' + normalizar(nome)),
      )
    )
      return [nome, 'Outros']
  }
}

export function orientacao(dados: string[], fornecedor: boolean, setor: string) {
  const cred = dados.includes('Palavra-passe')
  const financeiro = setor === 'Finanças' || dados.includes('IBAN') || dados.includes('Conta bancária')
  const id = dados.some((x) => ['NIF', 'Cartão de Cidadão', 'Documento de identificação'].includes(x))
  const empresa = [
    fornecedor
      ? 'Restringir os dados acessíveis a cada prestador e rever as permissões no fim dos contratos.'
      : 'Limitar os acessos por função e alertar para consultas ou exportações em massa.',
    id
      ? 'Conservar apenas os identificadores necessários e ocultar os restantes nos documentos de consulta.'
      : cred
        ? 'Exigir autenticação multifator e revogar as sessões que possam ter sido afetadas.'
        : 'Rever os prazos de conservação e testar o plano de resposta a incidentes.',
  ]
  const utilizador = financeiro
    ? 'Ativa alertas de movimentos na aplicação do banco. Nunca partilhes códigos de autorização.'
    : id
      ? 'Antes de partilhares uma cópia de um documento, confirma a finalidade e o canal do pedido.'
      : 'Usa uma palavra-passe exclusiva em cada serviço e ativa a autenticação multifator.'
  const agora = ['Consulta o aviso da entidade através do site ou da aplicação habitual.']
  if (cred)
    agora.push(
      'Altera a palavra-passe afetada e as que tenhas repetido noutros serviços. Termina as sessões desconhecidas.',
    )
  if (financeiro)
    agora.push(
      'Confere os movimentos da conta. Se identificares uma operação suspeita, liga para o número oficial do banco.',
    )
  else if (id)
    agora.push(
      'Se receberes uma comunicação sobre um contrato que não reconheces, contacta a entidade por um canal independente.',
    )
  else agora.push('Desconfia de mensagens que usem os teus dados para pedir pagamentos ou códigos de acesso.')
  return {
    empresa: empresa.join('\n'),
    utilizador,
    agora: agora.join('\n'),
    canal: '',
    risco:
      cred || dados.includes('Dados de saúde')
        ? 'Muito alto'
        : id || dados.includes('IBAN') || dados.includes('Conta bancária')
          ? 'Alto'
          : dados.includes('Dados por especificar')
            ? 'Por avaliar'
            : 'Médio',
  }
}
export const tipos: [RegExp, string][] = [
  [/\b(?:emails?|e-mails?|correio eletronico)\b/, 'Email'],
  [/\b(?:telefones?|telemovel|telemoveis|telefonicos?)\b/, 'Telefone'],
  [/\b(?:moradas?|enderecos postais)\b/, 'Morada'],
  [/\b(?:nif|numeros? de contribuinte)\b/, 'NIF'],
  [/\b(?:cartao|cartoes) (?:de |do )cidadao\b/, 'Cartão de Cidadão'],
  [/\bfiliacao\b/, 'Filiação'],
  [/\bniss\b/, 'NISS'],
  [/\bdatas? de nascimento\b/, 'Data de nascimento'],
  [/\bnomes?\b(?! de utilizador)/, 'Nome'],
  [/\b(?:iban|ibans)\b/, 'IBAN'],
  [/\b(?:palavras?[ -]passe|passwords?)\b/, 'Palavra-passe'],
  [/\b(?:dados clinicos|dados de saude)\b/, 'Dados de saúde'],
]
function daNoticia(item: Item, canal: Canal, agora: number): Ficha | undefined {
  const url = new URL(item.link.trim())
  if (
    url.origin !== new URL(canal.url).origin ||
    url.username ||
    url.password ||
    !url.pathname.startsWith(canal.prefixo) ||
    url.pathname.length < 12 ||
    /%40|@|[\\]/i.test(url.pathname)
  )
    return
  const ms = Date.parse(item.pubDate)
  if (!Number.isFinite(ms) || ms > agora || agora - ms > 30 * 86400000) return
  const limpar = (s: string) =>
    s
      .replace(/<[^>]{0,1600}>/g, ' ')
      .replace(/&(?:\w+|#\d+);/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  const titulo = limpar(item.title)
  const t = normalizar(titulo)
  const resumo = normalizar(limpar(item.description).slice(0, 650))
  const texto = t + ' ' + resumo
  if (
    titulo.length > 180 ||
    t.includes('?') ||
    /\b(?:nao|nenhum|sem impacto|sem fuga|sem indicios|como prevenir|como evitar|como proteger|esclarece rumores|sobre o risco|em risco de|pode sofrer|em investigacao)\b/.test(
      t,
    ) ||
    !/\b(?:ciberataque|ataque informatico|dados|fuga de informacao|incidente de seguranca|informacao de clientes)\b/.test(
      t,
    )
  )
    return
  if (
    /\b(?:alegad\w*|desment\w*|nega\w*|ameac\w*|boato|simulacro|simulacao|supost\w*|tentativa de|grupo criminoso diz|nao (?:ha|houve|existem?|foram|expos|sofreu|comprometeu|detetou|identificou|encontrou|registou|reconhece|confirm\w*|teve|tem|acedeu|afetou|recolheu)|sem (?:quaisquer |qualquer )?(?:provas|indicios|evidencias|acesso|fuga)|evitou|falso alarme|poderia|risco de fuga|impediu|desmente)\b/.test(
      texto,
    )
  )
    return
  if (
    !/\b(?:dados pessoais|dados (?:d[aeo]s? |sobre )?(?:clientes|utilizadores|trabalhadores|alunos|utentes|passageiros|contribuintes)|informacao (?:pessoal|de clientes)|certidoes do registo automovel|contactos de clientes|fuga de dados)\b/.test(
      texto,
    )
  )
    return
  if (
    !/\b(?:acesso (?:indevido|nao autorizado)|obtencao nao autorizada|fuga de dados|divulgacao de dados|(?:expoe|expos|acedeu a|acede a|permitiu (?:o )?acesso a|extracao de|divulgou) (?:os |aos )?(?:dados|informacao|contactos)|dados (?:pessoais )?(?:divulgados|expostos|roubados|extraidos)|foram (?:divulgados|roubados|expostos|extraidos) dados)\b/.test(
      texto,
    )
  )
    return
  const local = entidade(titulo, texto, canal)
  if (!local) return
  const [nome, setor] = local
  const fornecedor = /\b(?:prestador|fornecedor|plataforma externa)\b/.test(texto)
  const positivos = texto
    .split(/[.!;]/)
    .filter((s) => !/(\bnao\b|\bsem\b|exclui|inviolad|intact|alerta para|recomenda)/.test(s))
    .join(' ')
  const dados = tipos.filter(([re]) => re.test(positivos)).map(([, d]) => d)
  dados.push(...detetarCategorias(texto))
  if (/certidoes do registo automovel/.test(texto)) dados.push('Certidões do registo automóvel')
  if (!dados.length) dados.push('Dados por especificar')
  const alvo = /\bclientes\b/.test(texto) ? 'dados de clientes' : 'dados pessoais'
  const tituloFicha = fornecedor
    ? 'Acesso a ' + alvo + ' através de um prestador externo'
    : dados.includes('Certidões do registo automóvel')
      ? 'Acesso indevido a certidões do registo automóvel'
      : dados.includes('Cartão de Cidadão')
        ? 'Exposição de dados de identificação e contactos'
        : 'Incidente com possível exposição de ' + alvo
  const fonte = canal.nome.startsWith('RTP')
    ? 'A RTP'
    : canal.nome === 'Cidadãos pela Cibersegurança'
      ? 'A iniciativa Cidadãos pela Cibersegurança'
      : 'O ' + canal.nome.split(' · ')[0]
  return {
    titulo: tituloFicha,
    entidade: nome,
    setor,
    data: new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' }),
    dados,
    certeza: 'Alcance em análise',
    factos:
      fonte +
      ' noticiou um incidente de segurança envolvendo ' +
      nome +
      ' com possível exposição de ' +
      alvo +
      '. ' +
      (fornecedor
        ? 'A notícia refere a intervenção de um prestador externo.'
        : dados.includes('Certidões do registo automóvel')
          ? 'A notícia refere a obtenção de certidões em massa.'
          : 'Consulta a fonte original para acompanhar a resposta da entidade.'),
    impacto: dados.includes('Dados por especificar')
      ? 'A informação recolhida não permite identificar todos os dados em causa nem quem foi afetado.'
      : 'As categorias indicadas baseiam-se na notícia. Os dados envolvidos podem variar de pessoa para pessoa.',
    fontes: [url.origin + url.pathname],
    ...orientacao(dados, fornecedor, setor),
  }
}

const classes = new Map(
  Object.entries({
    'Email addresses': 'Email',
    Names: 'Nome',
    'Phone numbers': 'Telefone',
    'Physical addresses': 'Morada',
    'Dates of birth': 'Data de nascimento',
    Passwords: 'Palavra-passe',
    'Government issued IDs': 'Documento de identificação',
    'Bank account numbers': 'Conta bancária',
    'Health records': 'Dados de saúde',
    Usernames: 'Nome de utilizador',
    'Private messages': 'Mensagens privadas',
    'IP addresses': 'Endereço IP',
    'Geographic locations': 'Localização',
    'Income levels': 'Rendimentos',
    'Financial transactions': 'Movimentos bancários',
    Signatures: 'Assinatura',
  }),
)
function doCatalogo(v: Record<string, unknown>, agora: number): Ficha | undefined {
  if (
    v.IsVerified !== true ||
    v.IsSensitive !== false ||
    v.IsFabricated !== false ||
    v.IsSpamList !== false ||
    v.IsMalware !== false ||
    v.IsStealerLog !== false ||
    v.IsRetired ||
    v.Attribution
  )
    return
  if (
    typeof v.Domain !== 'string' ||
    !/^(?:[a-z0-9-]+\.)+pt$/i.test(v.Domain) ||
    typeof v.Name !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,90}$/.test(v.Name)
  )
    return
  if (
    typeof v.Title !== 'string' ||
    !/^[\p{L}\p{N}][\p{L}\p{N}. &’'-]{0,85}$/u.test(v.Title) ||
    !Array.isArray(v.DataClasses)
  )
    return
  const ms = Date.parse(String(v.AddedDate))
  if (
    !Number.isFinite(ms) ||
    ms > agora ||
    typeof v.BreachDate !== 'string' ||
    !/^\d{4}-\d\d-\d\d$/.test(v.BreachDate) ||
    !(Date.parse(v.BreachDate) <= ms)
  )
    return
  const dados = [...new Set(v.DataClasses.flatMap((x) => classes.get(x) ?? []))]
  if (!dados.length) dados.push('Dados por especificar')
  return {
    entidade: v.Title,
    titulo: 'Exposição de dados associada a ' + v.Domain,
    data: new Date(ms).toISOString().slice(0, 10),
    incidente: v.BreachDate,
    setor: 'Outros',
    factos:
      'O Have I Been Pwned registou uma fuga de dados associada a ' +
      v.Domain +
      '. O serviço situa o incidente em ' +
      fecha(v.BreachDate) +
      '. A data de divulgação nesta ficha corresponde à entrada no catálogo.',
    impacto:
      'As categorias indicadas constam do catálogo público. Consulta a fonte para conhecer a lista completa e verifica o teu endereço de email no serviço.',
    dados,
    certeza: 'Exposição confirmada',
    fontes: ['https://haveibeenpwned.com/Breach/' + v.Name],
    ...orientacao(dados, false, 'Outros'),
  }
}

export function analisar(canal: Canal, corpo: string, agora = Date.now()): Resultado {
  if ('grupo' in canal) {
    const entradas = canal.prefixo ? rss(corpo, canal.grupo === 'rf' ? 800 : 250) : JSON.parse(corpo)?.hits
    if (!Array.isArray(entradas)) throw Error('Formato desconhecido')
    return analisarPistas(canal, entradas, agora)
  }
  const itens = canal.prefixo ? rss(corpo) : JSON.parse(corpo)
  if (!Array.isArray(itens)) throw Error('Formato desconhecido')
  const selecionadas: Ficha[] = []
  for (const item of itens) {
    try {
      const ficha = canal.prefixo ? daNoticia(item, canal, agora) : doCatalogo(item, agora)
      if (!ficha || ficha.data > hoje()) continue
      validar(ficha)
      selecionadas.push(ficha)
    } catch {
      /* Um item inválido não invalida a restante fonte. */
    }
  }
  return { nome: canal.nome, lidas: itens.length, selecionadas, falhou: false }
}
export async function recolher(grupo?: GrupoPistas): Promise<Resultado[]> {
  return Promise.all(
    canais
      .filter((c) => !grupo || ('grupo' in c && c.grupo === grupo))
      .map(async (c) => {
        let falha: Falha = 'rede'
        try {
          const corpo = await descarregar(
            c.url,
            c.prefixo ? 1_000_000 : 3_000_000,
            AbortSignal.timeout(10_000),
          )
          falha = 'formato'
          return analisar(c, corpo!.texto)
        } catch (e) {
          if (e instanceof FalhaResposta) falha = e.motivo
          else if (e instanceof DOMException && e.name === 'TimeoutError') falha = 'tempo_limite'
          return { nome: c.nome, lidas: 0, selecionadas: [], falhou: true, falha }
        }
      }),
  )
}
