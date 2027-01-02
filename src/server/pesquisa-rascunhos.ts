import { camposEmFalta, ErroEditorial, hoje, validar, type Ficha } from '../data/registro.ts'
import type { Base } from './db.ts'
import { contem, limpar, nomesEntidade, mesmoPeriodo } from './nomes-pistas.ts'
import { casoThreat, referenciaEditorial } from './referencias-pistas.ts'
import { publicacoes } from './notas-investigacao.ts'
import type { Artigo, Prova } from './provas.ts'

export type Alvo = {
  id: string
  versao: number
  entidade: string
  data: string
  incidente?: string
  fontes: string[]
}
export type Pesquisa = {
  alvo: Alvo
  provas: Prova[]
  ressalvas: string[]
  relacionadas: string[]
}
export type Referencia = {
  fonte: string
  nivel: 'alegacao' | 'relato' | 'documento'
  setor: string
  dados: string[]
  facto: string
  falta: string
  data?: string
  incidente?: string
  detecao?: string
  adicional?: string
}

// Nunca incluir uma revisão de uma notícia pública, uma retirada ou a amostra.
// Não transportar o texto da ficha no plano de leitura da ronda.
export const condicaoPrivada = `f.estado='Rascunho' AND f.visivel IS NULL AND f.publicada IS NULL
  AND NOT EXISTS (SELECT 1 FROM historico h WHERE h.ficha=f.id AND
    (h.autor='importação' OR h.acao IN ('Publicação','Publicação automática','Retirada')))`
export function alvosRascunhos(db: Base): Alvo[] {
  return db
    .prepare(
      `SELECT f.id,f.versao, f.trabalho->>'$.entidade' AS entidade,
    f.trabalho->>'$.data' AS data, f.trabalho->>'$.incidente' AS incidente,
    f.trabalho->'$.fontes' AS fontes FROM fichas f WHERE ` +
        condicaoPrivada +
        ' ORDER BY f.id',
    )
    .all()
    .map((row) => ({
      id: String(row.id),
      versao: Number(row.versao),
      entidade: String(row.entidade),
      data: String(row.data ?? ''),
      incidente: row.incidente ? String(row.incidente) : undefined,
      fontes: JSON.parse(String(row.fontes)) as string[],
    }))
}

// Complemento documental já lido pela redação. Ancorar uma única versão numa
// fonte que já esteja na ficha. Estes endereços não originam pedidos HTTP.
export function lerReferencias(texto: string, alvos: Alvo[]) {
  const mapa = new Map<string, Referencia>()
  if (!texto.trim()) return mapa
  const textoSeguro = (t: string, min: number, max: number) =>
    t.length >= min && t.length <= max && !/[<>@\\\p{C}]|https?:|\d{9}/iu.test(t)
  const dataValida = (v?: string) =>
    !v ||
    (/^\d{4}-\d\d-\d\d$/.test(v) &&
      v <= hoje() &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v)
  const aceita = (url: string) =>
    !!referenciaEditorial(url) &&
    /^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_/.\-]+$/.test(url) &&
    url.length <= 600 &&
    publicacoes.has(new URL(url).origin)
  for (const [i, l] of texto.trim().split(/\r?\n/).entries()) {
    const [
      fonte,
      nivel,
      setor = '',
      lista = '',
      facto = '',
      falta = '',
      data,
      incidente,
      detecao,
      adicional,
      ...extra
    ] = l.split('|').map((v) => v.trim())
    const encontradas = alvos.filter((f) => f.fontes.includes(fonte))
    const f = encontradas[0]
    const dados = [
      ...new Set(
        lista
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean),
      ),
    ]
    if (
      i >= 40 ||
      encontradas.length !== 1 ||
      mapa.has(f.id) ||
      extra.length ||
      !['alegacao', 'relato', 'documento'].includes(nivel) ||
      !(aceita(fonte) || (nivel === 'alegacao' && !!casoThreat(fonte))) ||
      (adicional && !aceita(adicional)) ||
      (setor && !textoSeguro(setor, 3, 70)) ||
      !textoSeguro(facto, 18, 900) ||
      !textoSeguro(falta, 12, 620) ||
      dados.length > 20 ||
      dados.some((d) => !textoSeguro(d, 2, 70) || (nivel === 'alegacao' && !/alegação/i.test(d))) ||
      ![data, incidente, detecao].every(dataValida) ||
      (incidente &&
        ((detecao && detecao < incidente) || ((data || f.data) && (data || f.data) < incidente))) ||
      (nivel === 'alegacao' && (incidente || detecao))
    )
      throw new ErroEditorial(
        'Revê a referência da linha ' +
          (i + 1) +
          '. Verifica a fonte do rascunho, a qualificação, os campos e as datas.',
      )
    mapa.set(f.id, {
      fonte,
      nivel: nivel as Referencia['nivel'],
      setor,
      dados,
      facto,
      falta,
      data: data || undefined,
      incidente: incidente || undefined,
      detecao: detecao || undefined,
      adicional: adicional || undefined,
    })
  }
  return mapa
}

// A pesquisa é local sobre os índices do catálogo. Nunca incluir nomes de
// rascunhos nas consultas externas nem seguir ligações de texto livre.
export function pesquisarRascunhos(alvos: Alvo[]) {
  const pesquisas: Pesquisa[] = alvos.map((alvo) => ({ alvo, provas: [], ressalvas: [], relacionadas: [] }))
  const idx = pesquisas.map((p) => ({
    p,
    nomes: nomesEntidade(p.alvo.entidade),
    urls: p.alvo.fontes.map(referenciaEditorial).filter(Boolean),
  }))
  const termos = new Set(idx.flatMap((a) => a.nomes))
  const reservadas = new Set<string>()
  const relevante = (s: string) => {
    const t = limpar(s)
    for (const n of termos) if (contem(t, n)) return true
    return false
  }
  function unica(url: string, data: string, texto: string, exato: boolean) {
    const ref = referenciaEditorial(url)
    if (!ref || !data || data > hoje()) return
    const t = limpar(texto)
    const candidatas = idx.filter(({ p: { alvo }, urls, nomes }) => {
      if (urls.includes(ref)) return true
      if (!mesmoPeriodo(alvo, { data })) return false
      return nomes.some((n) => (exato ? nomesEntidade(texto).includes(n) : contem(t, n)))
    })
    if (candidatas.length === 1) return candidatas[0].p
  }
  function artigo(a: Artigo) {
    if (!['Oficial', 'Imprensa'].includes(a.tipo) || a.ficha) return
    const p = unica(a.url, a.data, a.titulo, false)
    if (!p) return
    const t = limpar(a.titulo + ' ' + a.corpo.slice(0, 1800))
    if (
      !/\b(?:ciberataque|fuga de dados|intrusao|acesso indevido|incidente de seguranca|dados pessoais|violacao de dados|exposicao de dados)\b/.test(
        t,
      )
    )
      return
    const negativas =
      /\b(?:desment\w*|negou|nega|sem (?:indicios|provas|evidencia)|nao (?:houve|ocorreu|afetou|foram expostos|se confirmou|detetou))\b/
    const arr = negativas.test(t) ? p.ressalvas : p.relacionadas
    if (arr.length < 5 && !arr.includes(a.url)) arr.push(a.url)
  }
  function concluir(provas: Prova[]) {
    for (const prova of provas) {
      if (prova.id || !prova.exposicao || prova.sancao) continue
      const p = unica(prova.url, prova.data, prova.entidade, true)
      if (!p || !nomesEntidade(prova.entidade).some((n) => nomesEntidade(p.alvo.entidade).includes(n)))
        continue
      reservadas.add(prova.url)
      if (!p.provas.some((v) => v.url === prova.url)) p.provas.push(prova)
    }
    return pesquisas
  }
  return { relevante, artigo, concluir, reservadas }
}

export function lacunas(f: Ficha) {
  const campos: string[] = [...camposEmFalta(f)]
  if (f.setor === 'Por determinar') campos.push('setor por determinar')
  if (f.dados.length && f.dados.every((d) => /^dados por especificar$/i.test(d)))
    campos.push('categorias por especificar')
  try {
    validar(f)
  } catch (e) {
    if (!(e instanceof ErroEditorial)) throw e
    if (!campos.length || !e.message.startsWith('Preenche ')) campos.push(e.message)
  }
  return campos
}
