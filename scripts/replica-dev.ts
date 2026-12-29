// Constrói uma base nova só com o que o portal publica. Não usa contas de produção.
import { ok } from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { parse, type ElementNode, type DocumentNode } from 'ultrahtml'
import { querySelectorAll } from 'ultrahtml/selector'
import { decodeHTML } from 'entities'
import { abrir, transacao } from '../src/server/db.ts'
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
  const [factos, impacto] = todos('.copy > p')
  const [empresa, utilizador] = todos('.copy > ul')
  ok(factos && impacto && empresa && utilizador && todos('.copy > ul').length === 2)
  comparar(linhas(doc, '.story h1'), r.titulo)
  comparar(
    todos('.sources a').map((a) => decodeHTML(a.attributes.href)),
    r.fontes,
  )
  const corpo = todos('.copy')[0].children.filter((n): n is ElementNode => n.type === 1)
  const resposta = corpo.findIndex((n) => n.name === 'h2' && texto(n).trim() === 'Resposta da entidade')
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
    factos: texto(factos).trim(),
    impacto: texto(impacto).trim(),
    agora: linhas(doc, '.now li'),
    empresa: linhas(empresa, 'li'),
    utilizador: linhas(utilizador, 'li'),
    canal: decodeHTML(todos('.story .official')[0]?.attributes.href || ''),
    logotipo: todos('.story-title img')[0]?.attributes.src || '',
    ...(a
      ? {
          certificacao: texto(a)
            .replace(/\s*↗\s*$/, '')
            .trim(),
          fonteCertificado: decodeHTML(a.attributes.href),
        }
      : {}),
    ...(resposta >= 0 ? { resposta: texto(corpo[resposta + 1]).trim() } : {}),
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
        // Mantém a ordem da lista quando várias fichas têm a mesma data de divulgação.
        const publicada = new Date(Date.parse(instante) - i).toISOString()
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
    const dados = Buffer.from(db.serialize())
    ok(dados.byteLength <= 8 * 1024 * 1024)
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
