import type { APIRoute } from 'astro'
import prompt from '../../../docs/brechas-pt-prompt.md?raw'
import fontes from '../../../docs/brechas-pt-fontes.json?raw'

// Apenas documentação. A leitura nunca desencadeia uma consulta ou uma escrita.
export const GET: APIRoute = ({ url, locals, redirect }) => {
  if (!locals.sessao) return redirect('/admin/entrar')
  const json = url.searchParams.get('ficheiro') === 'fontes'
  return new Response(json ? fontes : prompt, {
    headers: {
      'Content-Type': json ? 'application/json; charset=utf-8' : 'text/markdown; charset=utf-8',
      'Content-Disposition': 'attachment; filename="brechas-pt-' + (json ? 'fontes.json' : 'prompt.md') + '"',
    },
  })
}
