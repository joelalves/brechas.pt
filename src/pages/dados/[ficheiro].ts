import type { APIRoute } from 'astro'
import { csv, origem, indicadores, linhaPublica } from '../../data/publico.ts'
import { serieAnual } from '../../data/indicadores.ts'
import { filtrar } from '../../data/registro.ts'
export const GET: APIRoute = ({ url, params, locals }) => {
  const ficheiro = params.ficheiro!
  if (!/^(indicadores|registo|anual)\.(csv|json)$/.test(ficheiro)) return new Response(null, { status: 404 })
  const serie = ficheiro.startsWith('indicadores')
  const dados = ficheiro.startsWith('anual')
    ? serieAnual(locals.publicacoes ?? [])
    : serie
      ? indicadores()
      : filtrar(locals.publicacoes ?? [], url.searchParams).map((f) => linhaPublica(f, origem(url)))
  if (ficheiro.endsWith('.json')) return Response.json(dados)
  const campos = dados.length
    ? Object.keys(dados[0])
    : [
        'id',
        'entidade',
        'titulo',
        'setor',
        'data',
        'tipo',
        'regiao',
        'incidente',
        'detecao',
        'fornecedor',
        'dados',
        'risco',
        'certeza',
        'estado',
        'url',
        'fontes',
        'revista',
        'atribuicao',
      ]
  return new Response(csv(dados, campos), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="' + ficheiro + '"',
    },
  })
}
