import { normalizar } from '../data/busqueda.ts'
import { lerXml, type Resultado } from './fontes.ts'
import { consultar, FalhaResposta, type Falha } from './ligacoes.ts'
import { pistaPublica } from './provas.ts'

// O CNCS já fornece o comunicado no RSS. Repetir uma única vez perante uma
// falha transitória, nunca por recusa HTTP, falha de TLS ou formato inesperado.
export function repetirIndiceCNCS(id: string, motivo?: Falha) {
  return id === 'F66' && (motivo === 'ligacao_interrompida' || motivo === 'tempo_limite')
}

// Os dois RSS são os índices oficiais do dia. Usar só os sumários do Tribunal
// Constitucional, sem abrir os acórdãos nem enviar texto judicial à IA.
const primeira = 'https://files.diariodarepublica.pt/rss/serie1-html.xml'
const segunda = 'https://files.diariodarepublica.pt/rss/serie2%26parte%3Dd-html.xml'
type Canal = { id: string; ativa?: boolean; indicesReserva?: string[] }

export function reservasValidas({ id, indicesReserva: fontes }: Canal) {
  return (
    fontes === undefined ||
    (id === 'F31' &&
      Array.isArray(fontes) &&
      fontes.length <= 2 &&
      fontes.every((url) => url === primeira || url === segunda) &&
      new Set(fontes).size === fontes.length)
  )
}

const tema = /\b(?:cnpd|rgpd|protecao de dados|violacao de dados|fuga de dados|ciberataque)\b/
const caminho =
  /^https:\/\/diariodarepublica\.pt\/dr\/detalhe\/acordao(?:-tribunal-constitucional)?\/(\d{1,6})-(20\d\d)-\d{1,14}$/
const titulo =
  /^acordao(?: do tribunal constitucional)? n\.º (\d{1,6})\/(20\d\d)\b.*\bserie (ii?) de (20\d\d-\d\d-\d\d)$/
function lerSumarios(xml: string, url: string, agora: number, r: Resultado) {
  const itens = lerXml(xml, 'RSS', Infinity)
  let lidas = 0
  for (const i of itens) {
    const link = i.link.trim()
    const destino = caminho.exec(link)
    if (!destino) continue
    const nome = normalizar(i.title).replace(/\s+/g, ' ')
    const decisao = titulo.exec(nome)
    if (
      !decisao ||
      decisao[1] !== destino[1] ||
      decisao[2] !== destino[2] ||
      decisao[3] !== (url === primeira ? 'i' : 'ii')
    )
      continue
    const texto = normalizar(i.description.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ')
    if (!/^tribunal constitucional\b/.test(texto) && !nome.startsWith('acordao do tribunal constitucional '))
      continue
    const data = decisao[4]
    const ms = Date.parse(data)
    if (
      !Number.isFinite(ms) ||
      new Date(ms).toISOString().slice(0, 10) !== data ||
      ms > agora ||
      agora - ms > 30 * 86400000
    )
      continue
    lidas++
    if (!tema.test(texto)) continue
    r.pistas ??= []
    if (!r.pistas.some((p) => p.fonte === link))
      r.pistas.push(
        pistaPublica(link, data, 'Rever acórdão do Tribunal Constitucional · Diário da República'),
      )
  }
  return lidas
}

type Acesso = {
  limite: AbortSignal
  destino: (url: string, max: number) => Parameters<typeof consultar>[2]
  emPausa: (dominio: string) => boolean
  verificarLimite: (resultado: Resultado) => void
}

export async function consultarReservasTC(f: Canal, r: Resultado, agora: number, acesso: Acesso) {
  if (
    f.ativa === false ||
    !f.indicesReserva?.length ||
    !reservasValidas(f) ||
    !r.falhou ||
    r.falha === 'http_429' ||
    r.falha === 'pausa_429'
  )
    return
  // Pedidos em série ao mesmo domínio. Uma falha da reserva nunca substitui
  // o motivo original. Se houver 429, não voltar a contactar o mesmo domínio.
  for (const url of f.indicesReserva) {
    if (acesso.limite.aborted || acesso.emPausa(new URL(url).hostname)) break
    const canal: Resultado = { id: f.id, nome: r.nome, lidas: 0, selecionadas: [], falhou: false }
    await consultar(canal, 'indice', acesso.destino(url, 1_500_000), (corpo) => {
      if (!corpo) throw new FalhaResposta('formato')
      canal.lidas = lerSumarios(corpo.texto, url, agora, r)
    })
    acesso.verificarLimite(canal)
    const m = canal.movimentos?.[0]
    if (m && 'operacao' in m) {
      if (!canal.falhou) {
        m.entradas = canal.lidas
        r.indicesDiario = (r.indicesDiario ?? 0) + 1
        r.lidas += canal.lidas
      }
      ;(r.movimentos ??= []).push(m)
    }
  }
}
