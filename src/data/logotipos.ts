import { readdirSync } from 'node:fs'

// Um logótipo escolhido pela redação tem prioridade sobre a correspondência exata.
export const marcas: Record<string, string> = {
  // Registo português. Origens e critérios em docs/logotipos.md.
  'aces-entre-douro-e-vouga-ii-aveiro-norte': 'aces-aveiro-norte',
  adene: 'adene',
  'altice-portugal': 'altice-portugal',
  'ccdr-centro': 'ccdr-centro',
  cinel: 'cinel',
  credibom: 'credibom',
  ctt: 'ctt',
  'direcao-geral-da-saude-sinave': 'dgs',
  'dominios-pt': 'dominios-pt',
  'el-corte-ingles': 'el-corte-ingles',
  epal: 'epal',
  facebook: 'facebook',
  fidelidade: 'fidelidade',
  ikea: 'ikea',
  impresa: 'impresa',
  impress: 'impress',
  'infraestruturas-de-portugal': 'infraestruturas-de-portugal',
  'irn-automovel-online': 'irn',
  'jogos-santa-casa': 'jogos-santa-casa',
  'louis-vuitton': 'louis-vuitton',
  'market-moveis': 'market-moveis',
  'metro-mondego': 'metro-mondego',
  'ministerio-da-administracao-interna': 'republica-portuguesa',
  'ministerio-da-saude': 'republica-portuguesa',
  'municipio-de-gondomar': 'municipio-de-gondomar',
  'municipio-de-lisboa': 'municipio-de-lisboa',
  'municipio-de-nelas': 'municipio-de-nelas',
  'municipio-de-setubal': 'municipio-de-setubal',
  mypos: 'mypos',
  'portal-base': 'portal-base',
  'repsol-portugal': 'repsol-portugal',
  'seguranca-social': 'seguranca-social',
  'servico-nacional-de-saude': 'sns',
  'servicos-partilhados-do-ministerio-da-saude': 'spms',
  sesaram: 'sesaram',
  'smas-de-sintra': 'smas-de-sintra',
  'spin-banco-de-portugal': 'banco-de-portugal',
  'tap-air-portugal': 'tap-air-portugal',
  trezor: 'trezor',
  trivalor: 'trivalor',
  'universidade-catolica-portuguesa-porto': 'ucp-porto',
  'universidade-da-madeira': 'universidade-da-madeira',
  'universidade-de-aveiro': 'universidade-de-aveiro',
  'vila-gale': 'vila-gale',
  vimagua: 'vimagua',
  'vorwerk-portugal': 'vorwerk-portugal',
  worten: 'worten',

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
  // brechas.es até 715626c. Só identificam entidades com o mesmo nome.
  allianz: 'allianz',
  'alumbra-energia': 'alumbra',
  amv: 'amv',
  atrapalo: 'atrapalo',
  'consell-comarcal-del-baix-camp': 'baixcamp',
  benitatxell: 'benitatxell',
  bixoto: 'bixoto',
  castelldans: 'castelldans',
  'castilla-termal': 'castillatermal',
  'centro-dramatico-nacional': 'centrodramaticonacional',
  cofrm: 'cofrm',
  'costa-serra': 'costaserra',
  desigual: 'desigual',
  ebury: 'ebury',
  exalate: 'exalate',
  farmaciasdirect: 'farmaciasdirect',
  fibes: 'fibes',
  foxit: 'foxit',
  gameria: 'gameria',
  gorgias: 'gorgias',
  guess: 'guess',
  hotelinking: 'hotelinking',
  'industrial-copera': 'industrialcopera',
  'joyerias-sanchez': 'joyeriassanchez',
  'm3-global-research': 'm3globalresearch',
  'maisons-du-monde': 'maisonsdumonde',
  mazda: 'mazda',
  michelin: 'michelin',
  microfusa: 'microfusa',
  'mysterium-vpn': 'mysterium',
  'native-instruments': 'nativeinstruments',
  'odeon-multicines': 'odeonmulticines',
  paiporta: 'paiporta',
  plaud: 'plaud',
  properstar: 'properstar',
  qdivzero: 'qdivzero',
  rfef: 'rfef',
  sicnova: 'sicnova',
  skello: 'skello',
  thingsboard: 'thingsboard',
  timp: 'timp',
  'villarreal-cf': 'villarreal',
  villena: 'villena',
  vivaticket: 'vivaticket',
  yunbit: 'yunbit',
  zapier: 'zapier',
  zoho: 'zoho',
}

declare const __BRECHAS_LOGOS__: string[]
const locais = new Set(
  (typeof __BRECHAS_LOGOS__ === 'undefined'
    ? readdirSync(new URL('../../public/logos/', import.meta.url))
    : __BRECHAS_LOGOS__
  )
    .filter((n) => /^[a-z0-9-]+\.(?:png|webp|svg)$/.test(n))
    .map((n) => '/logos/' + n),
)
export const logotipos = [...new Set(Object.values(marcas))].filter((n) => locais.has('/logos/' + n + '.png'))
const alternativas = new Map(logotipos.map((n) => ['/logos/' + n + '.png', '/logos/' + n + '.webp']))
for (const webp of alternativas.values()) locais.add(webp)
export function logotipo(id: string, escolha?: string) {
  const imagem = escolha || (Object.hasOwn(marcas, id) ? '/logos/' + marcas[id] + '.png' : '')
  return { imagem, webp: alternativas.get(imagem) }
}

// Índice limitado aos ficheiros instalados, sem guardar nomes de pesquisas ou notícias.
const porNome = new Map<string, string>()
for (const ext of ['svg', 'webp', 'png'])
  for (const caminho of locais)
    if (caminho.endsWith('.' + ext)) porNome.set(caminho.slice('/logos/'.length, -ext.length - 1), caminho)

export function marcaLocal(id: string, escolha?: string) {
  if (escolha && locais.has(escolha)) return escolha
  const { imagem } = logotipo(id)
  if (locais.has(imagem)) return imagem
  return porNome.get(id)
}
