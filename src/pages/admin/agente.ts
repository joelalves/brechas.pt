import type { APIRoute } from 'astro'
import prompt from '../../../docs/brechas-pt-prompt.md?raw'
import fontes from '../../../docs/brechas-pt-fontes.json?raw'
import pesquisa from '../../../docs/brechas-pt-pesquisa.html?raw'
import { prepararPesquisa } from '../../data/pesquisa.ts'

// A leitura nunca desencadeia uma ronda. Os dois documentos pertencem ao mesmo build.
export const GET: APIRoute = ({ url, locals, redirect }) => {
  if (!locals.sessao) return redirect('/admin/entrar')
  const ficheiro = url.searchParams.get('ficheiro')
  const [conteudo, tipo, nome] =
    ficheiro === 'pesquisa'
      ? [prepararPesquisa(pesquisa, prompt, JSON.parse(fontes)), 'text/html', 'pesquisa.html']
      : ficheiro === 'fontes'
        ? [fontes, 'application/json', 'fontes.json']
        : [prompt, 'text/markdown', 'prompt.md']
  return new Response(conteudo, {
    headers: {
      'Content-Type': tipo + '; charset=utf-8',
      'Content-Disposition': 'attachment; filename="brechas-pt-' + nome + '"',
    },
  })
}
