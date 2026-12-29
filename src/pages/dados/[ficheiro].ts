import { camposCoima, resumoCoimas } from '../../data/sancoes.ts'
import type { APIRoute } from 'astro'
import { csv, origem, indicadores, linhaPublica } from '../../data/publico.ts'
import { serieAnual } from '../../data/indicadores.ts'
import { filtrar } from '../../data/registro.ts'
export const GET: APIRoute = ({ url, params, locals }) => {
  const ficheiro = params.ficheiro!
  if (!/^(indicadores|registo|anual|coimas|acompanhamento)\.(csv|json)$/.test(ficheiro))
    return new Response(null, { status: 404 })
  const serie = ficheiro.startsWith('indicadores')
  const processos = ficheiro.startsWith('coimas')
  const dados = processos
    ? resumoCoimas(locals.publicacoes ?? []).processos.map((f) => ({
        id: f.id,
        entidade: f.entidade,
        data_divulgacao: f.data,
        url: origem(url) + '/brecha/' + f.id + '#coima',
        ...camposCoima(f.sancao),
      }))
    : ficheiro.startsWith('anual')
      ? serieAnual(locals.publicacoes ?? [])
      : serie
        ? indicadores()
        : filtrar(
            (ficheiro.startsWith('acompanhamento') ? locals.emInvestigacao : locals.publicacoes) ?? [],
            url.searchParams,
          ).map((f) => linhaPublica(f, origem(url)))
  locals.log?.exportacao(ficheiro, dados.length)
  if (ficheiro.endsWith('.json')) return Response.json(dados)
  const campos = dados.length
    ? Object.keys(dados[0])
    : processos
      ? ['id', 'entidade', 'data_divulgacao', 'url', ...Object.keys(camposCoima())]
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
          ...Object.keys(camposCoima()),
        ]
  return new Response(csv(dados, campos), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="' + ficheiro + '"',
    },
  })
}
