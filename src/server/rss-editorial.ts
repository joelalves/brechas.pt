import { decodeHTML } from 'entities'
import { lerXml } from './fontes.ts'
import { FalhaResposta } from './ligacoes.ts'

// O editor da F09 distribui o texto dos artigos no campo content:encoded.
// Estas consultas públicas são fixas. Não divulgar pesquisas, títulos ou dados
// privados do painel ao editor. Uma coincidência de palavras não basta.
const rss = 'https://www.ciberseguranca.pt/feed/'
const referencias = new Map([
  [
    'https://www.ciberseguranca.pt/tem-passe-da-metro-mondego-os-seus-dados-podem-estar-nas-maos-erradas/',
    rss + '?s=metro+mondego',
  ],
  [
    'https://www.ciberseguranca.pt/preencheu-um-formulario-nos-smas-de-sintra-o-seu-iban-pode-ter-sido-copiado/',
    rss + '?s=smas+sintra',
  ],
])

export function arquivoRSS(id: string, indice: string, url: string) {
  return id === 'F09' && indice === rss ? referencias.get(url) : undefined
}

export function artigoRSS(xml: string, url: string, agora: number) {
  const correspondencias = lerXml(xml, 'ArtigosRSS', 50).filter((i) => i.link.trim() === url)
  if (correspondencias.length !== 1) throw new FalhaResposta('formato')
  const item = correspondencias[0]
  const data = Date.parse(item.pubDate)
  if (!item.html || !item.title || !Number.isFinite(data) || data > agora) throw new FalhaResposta('formato')
  return {
    html: item.html,
    titulo: decodeHTML(item.title).replace(/\s+/g, ' ').slice(0, 240),
    data: new Date(data).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' }),
  }
}
