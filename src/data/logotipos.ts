// Um logótipo escolhido pela redação tem prioridade sobre a correspondência exata.
export const marcas: Record<string, string> = {
  abanca: 'abanca',
  appian: 'appian',
  edelvives: 'edelvives',
  funko: 'funko',
  olin: 'olin',
  'real-valladolid': 'valladolid',
  avantio: 'avantio',
  'banco-big': 'bancobig',
  coral: 'coral',
  'credito-y-caucion': 'creditoycaucion',
  linktree: 'linktree',
  metricool: 'metricool',
  'suomalainen-kirjakauppa': 'suomalainen',
  'timon-hotel': 'timonhotel',
  gofit: 'gofit',
  'energia-viva': 'energiaviva',
  'rua-abogados': 'ruaabogados',
  intelier: 'intelier',
  sercotel: 'sercotel',
  wonderbox: 'wonderbox',
  'ilustre-colegio-de-la-abogacia-de-madrid': 'icam',
  'ilustre-colegio-de-abogados-de-valencia': 'icav',
}

export const logotipos = [...new Set(Object.values(marcas))]
const alternativas = new Map(logotipos.map((n) => ['/logos/' + n + '.png', '/logos/' + n + '.webp']))
export function logotipo(id: string, escolha?: string) {
  const imagem = escolha || (Object.hasOwn(marcas, id) ? '/logos/' + marcas[id] + '.png' : '')
  return { imagem, webp: alternativas.get(imagem) }
}
