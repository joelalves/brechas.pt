import type { APIRoute } from 'astro'
import sharp from 'sharp'
import { logotipos } from '../../data/logotipos'

// Apenas o catálogo local participa no build. Os caminhos definidos pela redação
// continuam a funcionar independentemente de existir alternativa WebP.
export const prerender = true
export const getStaticPaths = () => logotipos.map((nome) => ({ params: { nome } }))
export const GET: APIRoute = async ({ params }) => {
  const nome = params.nome
  if (!nome || !logotipos.includes(nome)) return new Response(null, { status: 404 })
  const conteudo = await sharp('public/logos/' + nome + '.png')
    .webp({ lossless: true, effort: 6 })
    .toBuffer()
  return new Response(new Uint8Array(conteudo), { headers: { 'Content-Type': 'image/webp' } })
}
