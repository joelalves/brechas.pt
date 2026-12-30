import { camposCoima, resumoCoimas } from '../../data/sancoes.ts'
import type { APIRoute } from 'astro'
import { csv, origem, indicadores, linhaPublica } from '../../data/publico.ts'
import { serieAnual } from '../../data/indicadores.ts'
import { filtrar } from '../../data/registro.ts'
import { lerRegisto } from '../../server/registo-publico.ts'
export const GET: APIRoute = async ({ url, params, locals }) => {
  const ficheiro = params.ficheiro!
  if (!/^(indicadores|registo|anual|coimas|acompanhamento)\.(csv|json)$/.test(ficheiro))
    return new Response(null, { status: 404 })
  const serie = ficheiro.startsWith('indicadores')
  const processos = ficheiro.startsWith('coimas')
  const site = origem(url)
  const { publicacoes, emInvestigacao } = serie
    ? { publicacoes: [], emInvestigacao: [] }
    : await lerRegisto(locals)
  const dados = processos
    ? resumoCoimas(publicacoes).processos.map((f) => ({
        id: f.id,
        entidade: f.entidade,
        data_divulgacao: f.data,
        url: site + '/brecha/' + f.id + '#coima',
        ...camposCoima(f.sancao),
      }))
    : ficheiro.startsWith('anual')
      ? serieAnual(publicacoes)
      : serie
        ? indicadores()
        : filtrar(ficheiro.startsWith('acompanhamento') ? emInvestigacao : publicacoes, url.searchParams).map(
            (f) => linhaPublica(f, site),
          )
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
