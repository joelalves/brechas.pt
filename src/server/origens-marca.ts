// Imagens verificadas nos sites oficiais. A escolha editorial e os ficheiros locais têm prioridade.
// Só se aceitam identificadores completos. URLs nunca são construídos a partir dos dados de uma notícia.
const bancoDePortugal = 'https://www.bportugal.pt/themes/custom/bportugal/apple-touch-icon.png'
const vodafone = 'https://www.vodafone.pt/content/dam/favicon/apple-touch-icon.png'

const origens = new Map<string, string>([
  ['autoridade-tributaria', 'https://www.portaldasfinancas.gov.pt/at/html/assets/images/logo-at.png'],
  ['banco-de-portugal', bancoDePortugal],
  ['continente-online', 'https://mc.sonae.pt/wp-content/uploads/2021/11/continente-1.png'],
  ['meo', 'https://conteudos.meo.pt/Style%20Library/consumo/images/favicons/favicon-192x192.png'],
  ['millennium-bcp', 'https://www.millenniumbcp.pt/media/kq1jrxfx/apple-touch-icon.png'],
  [
    'novobanco',
    'https://www.novobanco.pt/etc.clientlibs/novobancopublicsites/clientlibs/clientlib-resources/resources/apple-touch-icon-180x180.png',
  ],
  ['vodafone', vodafone],
  ['vodafone-portugal', vodafone],

  // Alternativas para imagens locais em falta (ver também docs/logotipos.md).
  ['adene', 'https://www.adene.pt/wp-content/uploads/2026/01/cropped-icon_ADENE-192x192.png'],
  ['cinel', 'https://w3.cinel.pt/wp-content/uploads/2025/04/cropped-Logo_Simple-transparent-270x270.png'],
  ['direcao-geral-da-saude-sinave', 'https://www.dgs.pt/upload/DGSv9/imagens/i038120.png'],
  ['impresa', 'https://statics.impresa.pt/php-assets/impresa/active/assets/gfx/icon.png'],
  [
    'infraestruturas-de-portugal',
    'https://www.infraestruturasdeportugal.pt/themes/ip_corporativo_theme/images/logo-cor.png',
  ],
  ['louis-vuitton', 'https://www.louisvuitton.com/static_lvfront/apple-touch-icon.png'],
  ['metro-mondego', 'https://www.metromondego.pt/apple-touch-icon.png'],
  [
    'municipio-de-gondomar',
    'https://www.cm-gondomar.pt/wp-content/themes/gsk-portal-institucional/favicon/android-icon-192x192.png',
  ],
  [
    'municipio-de-nelas',
    'https://www.cm-nelas.pt/wp-content/uploads/2022/04/municipio-nelas-coracaodao-150x.png',
  ],
  ['mypos', 'https://static.mypos.com/public/info/images/fav/apple-touch-icon.png'],
  ['portal-base', 'https://www.impic.pt/impic/assets/misc/img/footer/base.png'],
  ['servico-nacional-de-saude', 'https://www.sns.gov.pt/apple-touch-icon.png'],
  [
    'servicos-partilhados-do-ministerio-da-saude',
    'https://www.spms.min-saude.pt/wp-content/uploads/2018/11/cropped-logo_spms_esfera_600x600-192x192.png',
  ],
  ['sesaram', 'https://www.sesaram.pt/portal/images/apple-touch-icon.png'],
  [
    'smas-de-sintra',
    'https://www.smas-sintra.pt/wp-content/themes/smas-portal/public/favicon/apple-touch-icon.png',
  ],
  ['spin-banco-de-portugal', bancoDePortugal],
  ['trezor', 'https://trezor.io/favicon/apple-touch-icon.png'],
  ['trivalor', 'https://links.trivalor.pt/Imagens/logo_tvl.png'],
  ['universidade-da-madeira', 'https://www.uma.pt/favicon-uma.png'],
  ['universidade-de-aveiro', 'https://www.ua.pt/favicon/apple-touch-icon.png'],
  ['vimagua', 'https://www.vimagua.pt/imgs/favicon/apple-touch-icon.png'],
])

export function origemOficial(id: string): string | undefined {
  return origens.get(id)
}
