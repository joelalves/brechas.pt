import type { APIRoute } from 'astro'
import { origem, xml } from '../data/publico.ts'
import { identificador } from '../data/registro.ts'
import { menu, anos } from '../data/indicadores.ts'
import { rotasTematicas, vistas } from '../data/rotas.ts'
import { guias } from '../data/guias.ts'
export const GET: APIRoute = ({ url, locals }) => {
  const lista = locals.publicacoes ?? []
  const site = origem(url)
  const rotas = new Set([
    '/',
    ...rotasTematicas(lista),
    ...menu.map((m) => m[0]).filter((m) => !m.includes('?') && !vistas.includes(m.slice(1))),
    '/entidades',
    ...anos(lista).map((a) => '/relatorio/' + a),
    ...guias.map((g) => '/guias/' + g.id),
    ...(locals.emInvestigacao ?? []).map((f) => '/brecha/' + f.id),
    ...lista.flatMap((f) => ['/brecha/' + f.id, '/entidade/' + identificador(f.entidade)]),
  ])
  const urls = [...rotas].map((r) => '<url><loc>' + xml(site + r) + '</loc></url>').join('')
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      urls +
      '</urlset>',
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  )
}
