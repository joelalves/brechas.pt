import { lerBytes } from './ligacoes.ts'
import { marcaWikidata } from './marca-wikidata.ts'

// Só URLs do catálogo revisto ou construídos pelos dois adaptadores de origem fixa.
// Não usar o domínio, os links ou as imagens sugeridas pelo texto de uma notícia.
async function pedir(url: string, signal: AbortSignal, json = false) {
  const res = await fetch(url, {
    redirect: 'error',
    credentials: 'omit',
    signal,
    headers: {
      'User-Agent': 'BrechasPT/1.0 (+https://brechas-pt.vercel.app/criterios)',
      Accept: json ? 'application/json' : 'image/png, image/jpeg, image/webp',
    },
  })
  const tipo = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (
    res.status !== 200 ||
    !tipo ||
    !(json ? tipo === 'application/json' : /^image\/(png|jpeg|webp)$/.test(tipo))
  ) {
    await res.body?.cancel()
    throw Error('Resposta de marca inválida')
  }
  return { tipo, dados: await lerBytes(res, 400 * 1024) }
}

export async function obterMarca(
  nome: string,
  url: string | undefined,
  signal: AbortSignal,
  dominios?: string[],
) {
  const origem =
    url ??
    (await marcaWikidata(
      nome,
      async (endpoint) => {
        const { dados } = await pedir(endpoint, signal, true)
        return JSON.parse(dados.toString('utf8'))
      },
      dominios,
    ))
  if (!origem) return
  const { tipo, dados } = await pedir(origem, signal)
  const formato = tipo.slice(6)
  // Rejeitar SVG, HTML e formatos disfarçados antes de os entregar ao descodificador.
  const valido =
    formato === 'png'
      ? dados.toString('hex', 0, 8) === '89504e470d0a1a0a'
      : formato === 'jpeg'
        ? dados.toString('hex', 0, 3) === 'ffd8ff'
        : dados.toString('latin1', 0, 4) === 'RIFF' && dados.toString('latin1', 8, 12) === 'WEBP'
  if (!valido) throw Error('Assinatura da imagem inválida')
  const { default: sharp } = await import('sharp')
  const imagem = sharp(dados, { limitInputPixels: 1024 * 1024, failOn: 'warning' })
  const meta = await imagem.metadata()
  if (
    meta.format !== formato ||
    (meta.pages && meta.pages > 1) ||
    Math.min(meta.width, meta.height) < 32 ||
    Math.max(meta.width, meta.height) > 1024
  )
    throw Error('Formato ou dimensões inválidos')
  signal.throwIfAborted()
  const webp = await imagem
    .resize(72, 72, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 86, alphaQuality: 90 })
    .toBuffer()
  if (webp.length > 8192) throw Error('Miniatura demasiado grande')
  return { origem, webp }
}
