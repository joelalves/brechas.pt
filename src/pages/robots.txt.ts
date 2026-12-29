import type { APIRoute } from 'astro'
import { origem } from '../data/publico.ts'
export const GET: APIRoute = ({ url, locals }) =>
  new Response(
    locals.demonstracao || locals.dev
      ? 'User-agent: *\nDisallow: /\n'
      : 'User-agent: *\nDisallow: /admin\nDisallow: /api/\nSitemap: ' + origem(url) + '/sitemap.xml\n',
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  )
