import { contem, entidadeThreat, limpar, mesmoPeriodo, nomesEntidade, proximas } from './nomes-pistas.ts'
import { normalizar } from '../data/busqueda.ts'
import { casoThreat, referenciaEditorial } from './referencias-pistas.ts'
import type { PistaPendente } from './pistas.ts'
import type { Artigo, Prova } from './provas.ts'
import type { pesquisaGrok } from './revisao-grok.ts'

type Grok = ReturnType<typeof pesquisaGrok>
type Sinal = PistaPendente & { incidente?: string }
export type Grupo = {
  entidade: string
  nomes: string[]
  pistas: Sinal[]
  provas: Prova[]
  ressalvas: string[]
  relatos: string[]
}
const nomes = (entidade: string) =>
  /^[A-Z]{3}$/.test(entidade) ? [entidade.toLowerCase()] : nomesEntidade(entidade)
const unico = <T>(lista: T[]) => (lista.length === 1 ? lista[0] : undefined)
const guardar = (urls: string[], url: string) => {
  if (urls.length < 6 && !urls.includes(url)) urls.push(url)
}
const seguro = (s: string) => (s && s.length <= 100 && !/[<>@:/\\]|\d{9}/.test(s) ? s : '')

// Um grupo tem uma âncora datada. Não usar ligações transitivas A-B-C para
// juntar dois episódios. As siglas curtas só servem para procurar títulos.
export function agrupar(pistas: PistaPendente[], grok?: Grok) {
  const grupos: Grupo[] = []
  const vistos = new Set<string>()
  const criar = (p: Sinal, entidade: string) =>
    grupos.push({
      entidade,
      nomes: nomes(entidade),
      pistas: [p],
      provas: [],
      ressalvas: [],
      relatos: [],
    })
  const ordem = (p: Sinal) => (p.canal === 'F67' ? 0 : p.canal === 'grok' ? 1 : 2)
  for (const p of [...pistas].sort((a, b) => ordem(a) - ordem(b) || a.id.localeCompare(b.id))) {
    if (vistos.has(p.id)) continue
    vistos.add(p.id)
    if (p.canal === 'F67' && casoThreat(p.fonte)) {
      criar(p, entidadeThreat(p.titulo) ?? '')
      continue
    }
    const sinal = p.canal === 'grok' ? grok?.sinais.get(p.fonte) : undefined
    const declarada = seguro(sinal?.entidade?.trim() ?? '')
    const item = { ...p, incidente: sinal?.incidente }
    const texto = limpar(sinal?.titulo ?? (URL.canParse(p.fonte) ? new URL(p.fonte).pathname : ''))
    const chaves = nomes(declarada)
    const refs = grok?.adicionais.get(p.fonte) ?? []
    const g = unico(
      grupos.filter((g) => {
        if (
          !mesmoPeriodo(g.pistas[0], item) ||
          (item.incidente && g.pistas.some((q) => q.incidente && q.incidente !== item.incidente))
        )
          return false
        if (refs.includes(g.pistas[0].fonte)) return true
        return g.nomes.some(
          (n) => chaves.includes(n) || ((!chaves.length || g.pistas[0].canal === 'F67') && contem(texto, n)),
        )
      }),
    )
    if (g) g.pistas.push(item)
    else criar(item, declarada)
  }
  return grupos
}

const assunto =
  /\b(?:dados pessoais|dados de clientes|dados de encomendas|informacao pessoal|registos de utilizadores|base de dados|bases de dados|dados de saude|personal data)\b/
const acesso =
  /\b(?:fuga|exposicao|expos|expoe|expostos|extraidos|acedidos|acesso indevido|acesso nao autorizado|descarreg|violacao|leak|breach)\w*\b/
const ressalva =
  /\b(?:sem (?:indicios|evidencia|sucesso|sinais)|desmentiu|nao (?:ha|houve|foram detetados|identificou|foram identificados|tiveram sucesso|detetou))\b/

// Cruzamento local dos índices oficiais e jornalísticos. Uma única leitura
// por artigo, mesmo quando várias pistas pediriam a mesma pesquisa. Nenhuma
// expressão da fila é interpolada numa URL ou enviada a um motor de busca.
export function pesquisaPistas(pistas: PistaPendente[], grok?: Grok) {
  const grupos = agrupar(pistas, grok)
  const termos = new Set(grupos.flatMap((g) => g.nomes))
  const diretas = new Map(grupos.flatMap((g) => g.pistas.map((p) => [p.fonte, g] as const)))
  const reservadas = new Set<string>()
  function relevante(titulo: string) {
    if (!titulo || !termos.size) return false
    const t = limpar(titulo)
    for (const n of termos) if (contem(t, n)) return true
    return false
  }
  function encontrar(url: string, data: string, texto: string) {
    const alvo = diretas.get(url)
    const candidatas = grupos.filter(
      (g) => g.pistas.some((p) => mesmoPeriodo(p, { data })) && g.nomes.some((n) => contem(texto, n)),
    )
    if (candidatas.length > 1 || (alvo?.nomes.length && !candidatas.includes(alvo))) return
    return unico(candidatas) ?? (alvo && proximas(alvo.pistas[0].data, data) ? alvo : undefined)
  }
  function artigo(a: Artigo, negativa: boolean) {
    if (!a.data || !['Oficial', 'Imprensa'].includes(a.tipo) || !referenciaEditorial(a.url)) return
    const g = encontrar(a.url, a.data, limpar(a.titulo))
    if (!g?.entidade || !g.nomes.length) return
    const texto = normalizar(a.titulo + ' ' + a.corpo.slice(0, 2000)).replace(/[^a-z0-9]+/g, ' ')
    if (negativa || (ressalva.test(texto) && /acesso|dados|tentativa|fraude/.test(texto))) {
      guardar(g.ressalvas, a.url)
    } else if (
      assunto.test(texto) &&
      acesso.test(texto) &&
      /(?:\bportug(?:al|ues\w*)\b|\bnacional\b)/.test(texto) &&
      !/\b(?:simulacao|exercicio|ficcao|simulacro|prevencao)\b/.test(texto)
    ) {
      guardar(g.relatos, a.url)
    }
  }
  function concluir(provas: Prova[]) {
    for (const p of provas) {
      if (!p.exposicao || p.sancao || !referenciaEditorial(p.url)) continue
      const encontrados = nomes(seguro(p.entidade))
      if (!encontrados.length) continue
      const alvo = encontrar(p.url, p.data, limpar(p.entidade))
      // O remetente pode omitir a organização. Nesse caso a identidade vem
      // da prova que o leitor analisou e o título privado apenas desambigua.
      const semNome = grupos.filter(
        (g) =>
          !g.entidade &&
          g.pistas.some(
            (s) =>
              s.canal === 'grok' &&
              grok?.sinais.has(s.fonte) &&
              mesmoPeriodo(s, p) &&
              encontrados.some((n) => contem(limpar(s.titulo), n)),
          ),
      )
      for (const g of new Set([alvo, ...semNome])) {
        if (!g) continue
        if (!g.entidade) {
          g.entidade = p.entidade
          g.nomes = encontrados
        }
        if (!g.nomes.some((n) => encontrados.includes(n))) continue
        if (!g.provas.some((v) => v.url === p.url)) g.provas.push(p)
        if (g.pistas.some((s) => s.canal === 'grok' || s.canal === 'F67')) reservadas.add(p.url)
      }
    }
    return grupos
  }
  return { relevante, artigo, concluir, reservadas, ativa: termos.size > 0 }
}
