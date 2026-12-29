import type { APIRoute } from 'astro'
import { textoCoima } from '../data/sancoes.ts'
import { origem, xml, linhaPublica } from '../data/publico.ts'
export const GET: APIRoute = ({ url, locals }) => {
  const site = origem(url)
  const itens = [...(locals.publicacoes ?? []), ...(locals.emInvestigacao ?? [])]
    .toSorted((a, b) => b.publicada.localeCompare(a.publicada))
    .slice(0, 100)
    .map((f) => {
      const l = linhaPublica(f, site)
      const link = xml(l.url)
      const titulo =
        (f.emInvestigacao ? '[Em investigação] ' : f.automatica ? '[Por validar] ' : '') +
        f.entidade +
        ' · ' +
        f.titulo
      return (
        '<item><title>' +
        xml(titulo) +
        '</title><link>' +
        link +
        '</link><guid>' +
        link +
        '</guid><pubDate>' +
        new Date(f.publicada).toUTCString() +
        '</pubDate><description>' +
        xml(
          [l.estado, f.certeza, 'Risco estimado — ' + f.risco, f.sancao && textoCoima(f.sancao), l.atribuicao]
            .filter(Boolean)
            .join(' · '),
        ) +
        '</description></item>'
      )
    })
    .join('')
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Brechas.pt</title><link>' +
      xml(site) +
      '/</link><description>Registo público de incidentes em Portugal</description><language>pt-PT</language>' +
      itens +
      '</channel></rss>',
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } },
  )
}
