import type { APIRoute } from 'astro'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
export const prerender = true
export const getStaticPaths = () => ['192', '512'].map((size) => ({ params: { size } }))
export const GET: APIRoute = async ({ params }) => {
  const size = Number(params.size)
  const svg = await readFile('public/huella.svg')
  const grafico = await sharp(svg, { density: 640 })
    .resize(Math.round(size * 0.76), Math.round(size * 0.76), { fit: 'inside' })
    .png()
    .toBuffer()
  const png = await sharp({ create: { width: size, height: size, channels: 4, background: '#f5f3f0' } })
    .composite([{ input: grafico }])
    .png()
    .toBuffer()
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } })
}
