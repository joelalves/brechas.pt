// Constrói uma base nova só com o que o portal publica. Não usa contas de produção.
import { ok } from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { parse, type ElementNode, type DocumentNode } from 'ultrahtml'
import { querySelectorAll } from 'ultrahtml/selector'
import { decodeHTML } from 'entities'
import { LIMITE_BLOB } from '../src/server/limite-blob.ts'
import { abrir, transacao, indexarPainel } from '../src/server/db.ts'
import { publicadas } from '../src/server/editorial.ts'
import { linhaPublica } from '../src/data/publico.ts'
import { validar, type Ficha } from '../src/data/registro.ts'
import { armazenamentoDev } from '../src/server/ambiente.ts'
import { head, put, BlobNotFoundError } from '@vercel/blob'

function comparar(a: unknown, b: unknown) {
  if (!isDeepStrictEqual(a, b))
    throw Error('A cópia difere da publicação. Revê o formato e repete a leitura.')
}

const origem = 'https://brechas-pt.vercel.app'
type Linha = ReturnType<typeof linhaPublica>
type No = Parameters<typeof querySelectorAll>[0]
const texto = (n: No): string =>
  n.type === 2 ? decodeHTML(n.value) : n.type === 1 || n.type === 0 ? n.children.map(texto).join('') : ''
const elementos = (n: No, s: string) => querySelectorAll(n, s) as ElementNode[]
const linhas = (n: No, s: string) =>
  elementos(n, s)
    .map((x) => texto(x).trim())
    .join('\n')

// A exportação dá as datas, fontes, decisões e estados. A notícia completa os textos
// públicos. Se o modelo da página mudar, interrompe a cópia antes da primeira escrita.
function noticia(r: Linha, html: string): Ficha {
  const doc: DocumentNode = parse(html)
  const todos = (s: string) => elementos(doc, s)
  // Ler a versão com parágrafos e continuar a aceitar o modelo anterior durante a transição.
  const [primeiro, segundo] = todos('.copy > p')
  const identificados = todos('.copy > p[data-campo]').length > 0
  const campo = (nome: string) =>
    todos('.copy > p[data-campo="' + nome + '"]')
      .map((p) => texto(p).trim())
      .join('\n\n')
  const factos = identificados ? campo('factos') : primeiro && texto(primeiro).trim()
  const impacto = identificados ? campo('impacto') : segundo && texto(segundo).trim()
  const destaques = [...new Set(todos('.copy strong[data-destaque]').map(texto))]
  const marcos = todos('.cronologia li').flatMap((dia) =>
    elementos(dia, '[data-marco]').map((item) => ({
      dia: elementos(dia, 'time')[0].attributes.datetime,
      texto: texto(elementos(item, 'span')[0]).trim(),
      fonte: decodeHTML(elementos(item, 'a')[0].attributes.href),
    })),
  )
  const [empresa, utilizador] = todos('.copy > ul')
  ok(factos && impacto && empresa && utilizador && todos('.copy > ul').length === 2)
  comparar(linhas(doc, '.story h1'), r.titulo)
  comparar(
    todos('.sources a').map((a) => decodeHTML(a.attributes.href)),
    r.fontes,
  )
  const corpo = todos('.copy')[0].children.filter((n): n is ElementNode => n.type === 1)
  const resposta = corpo.findIndex((n) => n.name === 'h2' && texto(n).trim() === 'Resposta da entidade')
  const esclarecimento = identificados
    ? campo('resposta')
    : resposta >= 0
      ? texto(corpo[resposta + 1]).trim()
      : ''
  ok(resposta < 0 || esclarecimento)
  const cert = corpo.find((n) => n.name === 'p' && texto(n).includes('Certificação documentada'))
  const a = cert && elementos(cert, 'a')[0]
  const {
    titulo,
    entidade,
    setor,
    data,
    tipo,
    regiao,
    incidente,
    detecao,
    fornecedor,
    risco,
    certeza,
    dados,
    fontes,
  } = r
  const ficha: Ficha = {
    titulo,
    entidade,
    setor,
    data,
    tipo,
    regiao,
    incidente,
    detecao,
    fornecedor,
    risco,
    certeza,
    dados,
    fontes,
    contextoEditado: 'sim',
    factos,
    impacto,
    ...(destaques.length ? { destaques } : {}),
    ...(marcos.length ? { marcos } : {}),
    agora: linhas(doc, '.now li'),
    empresa: linhas(empresa, 'li'),
    utilizador: linhas(utilizador, 'li'),
    canal: decodeHTML(todos('.story .official')[0]?.attributes.href || ''),
    logotipo:
      todos('.story-title picture.marca-entidade img')[0]?.attributes.src?.match(
        /^\/logos\/[a-z0-9-]+\.(png|webp|svg)$/,
      )?.[0] || '',
    ...(a
      ? {
          certificacao: texto(a)
            .replace(/\s*↗\s*$/, '')
            .trim(),
          fonteCertificado: decodeHTML(a.attributes.href),
        }
      : {}),
    ...(esclarecimento ? { resposta: esclarecimento } : {}),
    ...(r.estado === 'Em investigação' ? { emInvestigacao: 'sim' } : {}),
    sancao:
      r.coima_estado === 'desconhecida'
        ? null
        : {
            estado: r.coima_estado as NonNullable<Ficha['sancao']>['estado'],
            ambito: r.coima_ambito as NonNullable<Ficha['sancao']>['ambito'],
            processo: r.coima_processo,
            autoridade: r.coima_autoridade,
            data: r.coima_data_fonte,
            valor: String(r.coima_eur ?? ''),
            fonte: r.coima_fonte,
            acompanhamento: r.coima_acompanhamento,
            nota: r.coima_nota,
          },
  }
  validar(ficha)
  return ficha
}

async function ler(caminho: string) {
  const r = await fetch(origem + caminho, { redirect: 'error', signal: AbortSignal.timeout(25000) })
  if (!r.ok) throw Error('Resposta HTTP ' + r.status + ' ao ler a réplica pública')
  return r.text()
}
// O JSON não inclui o instante de publicação. A lista fornece a precisão dos
// milissegundos e o RSS inclui também os casos separados para investigação.
async function datasPublicas(obter: typeof ler, registo: Linha[], pendentes: Linha[]) {
  const datas = new Map<string, string>()
  const rss = parse(await obter('/rss.xml'))
  for (const item of elementos(rss, 'item')) {
    const url = linhas(item, 'guid')
    const quando = Date.parse(linhas(item, 'pubDate'))
    if (url.startsWith(origem + '/brecha/') && Number.isFinite(quando))
      datas.set(url.slice((origem + '/brecha/').length), new Date(quando).toISOString())
  }
  let vistos = 0
  for (let pagina = 1; vistos < registo.length; pagina++) {
    const doc = parse(await obter('/?pagina=' + pagina))
    const entradas = elementos(doc, 'a[data-publicada]')
    ok(entradas.length, 'A lista não contém as datas de publicação.')
    for (const e of entradas) {
      const linha = registo[vistos++]
      ok(linha && e.attributes.href === '/brecha/' + linha.id, 'A ordem do registo mudou durante a leitura.')
      const data = e.attributes['data-publicada']
      ok(data && Number.isFinite(Date.parse(data)), 'Falta uma data de publicação.')
      datas.set(linha.id, data)
    }
  }
  ok(
    pendentes.every((r) => datas.has(r.id)),
    'O RSS não contém as datas das notícias em investigação.',
  )
  return datas
}
export async function replicar(obter = ler) {
  const catalogo = async (nome: string): Promise<Linha[]> => {
    const linhas = JSON.parse(await obter('/dados/' + nome + '.json'))
    ok(
      Array.isArray(linhas) &&
        linhas.every(
          (r) =>
            /^[a-z0-9-]{1,90}$/.test(r.id) &&
            (nome === 'registo'
              ? ['Validada', 'Por validar'].includes(r.estado)
              : r.estado === 'Em investigação'),
        ),
    )
    return linhas
  }
  const registo = await catalogo('registo')
  const pendentes = await catalogo('acompanhamento')
  const todas = registo.concat(pendentes)
  ok(registo.length && new Set(todas.map((r) => r.id)).size === todas.length)
  const datas = await datasPublicas(obter, registo, pendentes)
  const fichas: Ficha[] = []
  for (let i = 0; i < todas.length; i += 4) {
    fichas.push(
      ...(await Promise.all(
        todas.slice(i, i + 4).map(async (r) => noticia(r, await obter('/brecha/' + r.id))),
      )),
    )
  }
  comparar(await catalogo('registo'), registo)
  comparar(await catalogo('acompanhamento'), pendentes)
  const db = abrir(':memory:')
  try {
    const inserir = db.prepare(
      'INSERT INTO fichas(id,estado,versao,trabalho,atualizada,visivel,publicada) VALUES(?,?,1,?,?,?,?)',
    )
    const anotar = db.prepare(
      "INSERT INTO historico(ficha,versao,autor,instante,acao,motivo) VALUES(?,1,'réplica pública',?,?,'')",
    )
    const instante = new Date().toISOString()
    transacao(db, () =>
      todas.forEach((r, i) => {
        const ficha = fichas[i]
        const validada = r.estado === 'Validada' || (r.estado === 'Em investigação' && !!r.revista)
        const visivel = JSON.stringify({ ...ficha, ...(!validada ? { automatica: true } : {}) })
        const publicada = datas.get(r.id)!
        inserir.run(
          r.id,
          validada ? 'Publicada' : 'Por validar',
          JSON.stringify(ficha),
          r.revista || instante,
          visivel,
          publicada,
        )
        anotar.run(r.id, r.revista || instante, r.revista ? 'Validação editorial' : 'Cópia pública')
      }),
    )
    const copia = publicadas(db)
    const exportar = (investigacao: boolean) =>
      copia.filter((f) => !!f.emInvestigacao === investigacao).map((f) => linhaPublica(f, origem))
    comparar(exportar(false), registo)
    comparar(exportar(true), pendentes)
    indexarPainel(db)
    const dados = Buffer.from(db.serialize())
    ok(dados.byteLength <= LIMITE_BLOB)
    return { dados, registo: registo.length, acompanhamento: pendentes.length }
  } finally {
    db.close()
  }
}

export async function iniciarDev() {
  const destino = armazenamentoDev(process.env)
  if (!destino) throw Error('Configuração da réplica DEV inválida')
  const { storeId, ficheiro } = destino
  try {
    await head(ficheiro, { storeId })
    console.log('DEV · cópia existente preservada')
    return
  } catch (e) {
    if (!(e instanceof BlobNotFoundError)) throw e
  }
  const { dados, registo, acompanhamento } = await replicar()
  await put(ficheiro, dados, {
    storeId,
    access: 'private',
    contentType: 'application/octet-stream',
    addRandomSuffix: false,
    allowOverwrite: false,
  })
  console.log('DEV · cópia verificada', { registo, acompanhamento })
}
