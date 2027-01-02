# Logótipos das entidades no Brechas.pt

A escolha do editor tem prioridade quando o ficheiro existe. Seguem-se as associações de [logotipos.ts](../src/data/logotipos.ts), os ficheiros cujo nome coincide com o identificador da entidade e a cópia guardada pelo agente. Sem uma imagem disponível, o portal mostra as iniciais. O navegador do visitante só recebe recursos locais.

Para acrescentar uma marca ao projeto, guardar um PNG em `public/logos/`, atualizar o mapa de associações e esta tabela. O build inventaria os ficheiros e cria as variantes WebP sem perdas dos PNG associados. Um caminho inexistente deixa de bloquear a procura.

## Recolha automática

Ao criar uma notícia ou um rascunho, o [agente](../src/server/marcas.ts) preenche o campo de logótipo com o caminho local disponível. Também procura a marca ao completar um rascunho e preserva as escolhas da redação. As fichas anteriores beneficiam do mesmo catálogo na apresentação, sem alterar a versão editorial. A comparação usa o nome completo, as variantes revistas e, em último caso, o nome sem a forma jurídica.

As novas fichas têm prioridade na recolha de imagens. Nos rascunhos da investigação automática, só são admitidos ficheiros locais e endereços fixos já verificados. Nenhum nome privado é enviado a um catálogo. A gravação das miniaturas exige que a ficha exista e ainda precise da imagem. O painel e o registo público apresentam as imagens guardadas, cada um para as fichas que pode mostrar.

1. Usar primeiro um [endereço oficial verificado](../src/server/origens-marca.ts). O Continente Online usa a marca Continente da MC.
2. Na falta dessa associação, aceitar o PNG do catálogo Have I Been Pwned quando a ficha cita a página exata do incidente e o identificador coincide com a entidade.
3. Para os restantes nomes, só depois da publicação, consultar o [Wikidata](https://www.wikidata.org/wiki/Property:P154) e o Wikimedia Commons. Exigir um nome inequívoco e um único logótipo atual. Se a origem portuguesa não estiver comprovada ou o nome só coincidir sem o sufixo «Portugal», exigir que o domínio HTTPS oficial atual (P856) coincida exatamente com o de uma fonte da ficha pública. A comparação ignora o prefixo `www.` e não estabelece ligações a esses endereços.

O agente não segue redirecionamentos nem visita endereços propostos nos textos das notícias. Aceita PNG, JPEG e WebP até 400 KiB, com dimensões entre 32 e 1024 píxeis por lado. Verifica a assinatura, descodifica a imagem e guarda apenas uma miniatura WebP até 72 × 72 píxeis e 8 KiB. O SQLite privado guarda a origem e a data na tabela `marcas_agente`. A página incorpora a miniatura no HTML. As exportações, o histórico editorial e o estado de validação da ficha mantêm-se inalterados.

Há um limite de três entidades por ronda e oito segundos para as ligações. A nova tentativa ocorre após 24 horas em caso de falha ou após sete dias sem correspondência. As imagens ocupam no máximo 384 KiB de conteúdo e o agente suspende as novas gravações de marcas quando a base atinge 75% do limite do Blob. Não há commits, publicações de código ou chamadas de IA para obter imagens.

## Ficheiros locais

Os logótipos e símbolos pertencem aos respetivos titulares e servem para identificar as entidades mencionadas. Para serviços como o SPIN, o Automóvel Online e o SINAVE, usa-se o símbolo da instituição responsável. Os dois ministérios partilham a marca da República Portuguesa. A identidade do ACES foi recolhida na primeira página do relatório de atividades de 2022. A marca da EPAL consta do mapa da Águas de Portugal. A imagem da Market Moveis vem do catálogo público do [Have I Been Pwned](https://haveibeenpwned.com/Breach/MarketMoveis).

As imagens foram extraídas de elementos de marca, ícones oficiais ou ficheiros do projeto de origem. O tratamento para a apresentação em tamanho reduzido limita-se à seleção do símbolo, recorte, redimensionamento proporcional e conversão de formato.

| Entidade | Ficheiro local | Origem da imagem |
| --- | --- | --- |
| ACES Entre Douro e Vouga II · Aveiro Norte | [`aces-aveiro-norte.png`](../public/logos/aces-aveiro-norte.png) | [bicsp.min-saude.pt](https://bicsp.min-saude.pt/pt/biufs/1/813/10032/2011595/QUEM%20SOMOS/Relat%C3%B3rio%20de%20Atividades%202022.pdf) |
| ADENE | [`adene.png`](../public/logos/adene.png) | [www.adene.pt](https://www.adene.pt/wp-content/uploads/2026/01/cropped-icon_ADENE-192x192.png) |
| Altice Portugal | [`altice-portugal.png`](../public/logos/altice-portugal.png) | [static.s-sfr.fr](https://static.s-sfr.fr/AlticeFrance/images/big-icon.png) |
| CCDR Centro | [`ccdr-centro.png`](../public/logos/ccdr-centro.png) | [gateway2.digital.gov.pt](https://gateway2.digital.gov.pt/pdun/minio/ces/sioe-org-083410000) |
| CINEL | [`cinel.png`](../public/logos/cinel.png) | [w3.cinel.pt](https://w3.cinel.pt/wp-content/uploads/2025/04/cropped-Logo_Simple-transparent-270x270.png) |
| Credibom | [`credibom.png`](../public/logos/credibom.png) | [www.credibom.pt](https://www.credibom.pt/#logo-mark) |
| CTT | [`ctt.png`](../public/logos/ctt.png) | [www.ctt.pt](https://www.ctt.pt/application/themes/images/logo-ctt.svg) |
| Direção-Geral da Saúde · SINAVE | [`dgs.png`](../public/logos/dgs.png) | [www.dgs.pt](https://www.dgs.pt/upload/DGSv9/imagens/i038120.png) |
| Dominios.pt | [`dominios-pt.png`](../public/logos/dominios-pt.png) | [www.dominios.pt](https://www.dominios.pt/wp-content/uploads/2026/03/logo-dominios-white-byteamblue.svg) |
| El Corte Inglés | [`el-corte-ingles.png`](../public/logos/el-corte-ingles.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/737a4b7d3b9f32b126ce1c3a88ad9d8922f2dfd8/public/logos/elcorteingles.png) |
| EPAL | [`epal.png`](../public/logos/epal.png) | [www.adp.pt](https://www.adp.pt/build/assets/mapa_portugal_adp-dSaBwndl.webp) |
| Facebook | [`facebook.png`](../public/logos/facebook.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/737a4b7d3b9f32b126ce1c3a88ad9d8922f2dfd8/public/logos/facebook.png) |
| Fidelidade | [`fidelidade.png`](../public/logos/fidelidade.png) | [24278696.fs1.hubspotusercontent-na1.net](https://24278696.fs1.hubspotusercontent-na1.net/hubfs/24278696/Fidelidade-Dev/fidelidade-logo.svg) |
| GoFit | [`gofit.png`](../public/logos/gofit.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/737a4b7d3b9f32b126ce1c3a88ad9d8922f2dfd8/public/logos/gofit.png) |
| IKEA | [`ikea.png`](../public/logos/ikea.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/737a4b7d3b9f32b126ce1c3a88ad9d8922f2dfd8/public/logos/ikea.png) |
| Impresa | [`impresa.png`](../public/logos/impresa.png) | [statics.impresa.pt](https://statics.impresa.pt/php-assets/impresa/active/assets/gfx/icon.png) |
| Impress | [`impress.png`](../public/logos/impress.png) | [smile2impress.com](https://smile2impress.com/pt) |
| Infraestruturas de Portugal | [`infraestruturas-de-portugal.png`](../public/logos/infraestruturas-de-portugal.png) | [www.infraestruturasdeportugal.pt](https://www.infraestruturasdeportugal.pt/themes/ip_corporativo_theme/images/logo-cor.png) |
| IRN · Automóvel Online | [`irn.png`](../public/logos/irn.png) | [gateway2.digital.gov.pt](https://gateway2.digital.gov.pt/pdun/minio/ces/sioe-org-152600000) |
| Jogos Santa Casa | [`jogos-santa-casa.png`](../public/logos/jogos-santa-casa.png) | [www.jogossantacasa.pt](https://www.jogossantacasa.pt/html/images/logo-jogos-santa-casa.png) |
| Louis Vuitton | [`louis-vuitton.png`](../public/logos/louis-vuitton.png) | [www.louisvuitton.com](https://www.louisvuitton.com/static_lvfront/apple-touch-icon.png) |
| Market Moveis | [`market-moveis.png`](../public/logos/market-moveis.png) | [Have I Been Pwned](https://logos.haveibeenpwned.com/MarketMoveis.png) |
| Metro Mondego | [`metro-mondego.png`](../public/logos/metro-mondego.png) | [www.metromondego.pt](https://www.metromondego.pt/apple-touch-icon.png) |
| Ministério da Administração Interna | [`republica-portuguesa.png`](../public/logos/republica-portuguesa.png) | [portugal.gov.pt](https://portugal.gov.pt/api/media/edge/Project/Portal-do-Governo/Portal-do-Governo/gc25/Logo.svg) |
| Ministério da Saúde | [`republica-portuguesa.png`](../public/logos/republica-portuguesa.png) | [portugal.gov.pt](https://portugal.gov.pt/api/media/edge/Project/Portal-do-Governo/Portal-do-Governo/gc25/Logo.svg) |
| Município de Gondomar | [`municipio-de-gondomar.png`](../public/logos/municipio-de-gondomar.png) | [www.cm-gondomar.pt](https://www.cm-gondomar.pt/wp-content/themes/gsk-portal-institucional/favicon/android-icon-192x192.png?v=2) |
| Município de Lisboa | [`municipio-de-lisboa.png`](../public/logos/municipio-de-lisboa.png) | [www.lisboa.pt](https://www.lisboa.pt/_assets/fbd086277289c830376535e37e006784/Images/brasao_logo.svg) |
| Município de Nelas | [`municipio-de-nelas.png`](../public/logos/municipio-de-nelas.png) | [www.cm-nelas.pt](https://www.cm-nelas.pt/wp-content/uploads/2022/04/municipio-nelas-coracaodao-150x.png) |
| Município de Setúbal | [`municipio-de-setubal.png`](../public/logos/municipio-de-setubal.png) | [www.mun-setubal.pt](https://www.mun-setubal.pt/wp-content/uploads/2026/02/Favicon_ID_CMS-cores.svg) |
| myPOS | [`mypos.png`](../public/logos/mypos.png) | [static.mypos.com](https://static.mypos.com/public/info/images/fav/apple-touch-icon.png) |
| Portal BASE | [`portal-base.png`](../public/logos/portal-base.png) | [www.impic.pt](https://www.impic.pt/impic/assets/misc/img/footer/base.png) |
| Repsol Portugal | [`repsol-portugal.png`](../public/logos/repsol-portugal.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/737a4b7d3b9f32b126ce1c3a88ad9d8922f2dfd8/public/logos/repsol.png) |
| Segurança Social | [`seguranca-social.png`](../public/logos/seguranca-social.png) | [gateway2.digital.gov.pt](https://gateway2.digital.gov.pt/pdun/minio/ces/sioe-org-090310000) |
| Serviço Nacional de Saúde | [`sns.png`](../public/logos/sns.png) | [www.sns.gov.pt](https://www.sns.gov.pt/favicon.svg) |
| Serviços Partilhados do Ministério da Saúde | [`spms.png`](../public/logos/spms.png) | [www.spms.min-saude.pt](https://www.spms.min-saude.pt/wp-content/uploads/2018/11/cropped-logo_spms_esfera_600x600-192x192.png) |
| SESARAM | [`sesaram.png`](../public/logos/sesaram.png) | [www.sesaram.pt](https://www.sesaram.pt/portal/images/apple-touch-icon.png) |
| SMAS de Sintra | [`smas-de-sintra.png`](../public/logos/smas-de-sintra.png) | [www.smas-sintra.pt](https://www.smas-sintra.pt/wp-content/themes/smas-portal/public/favicon/apple-touch-icon.png) |
| SPIN · Banco de Portugal | [`banco-de-portugal.png`](../public/logos/banco-de-portugal.png) | [www.bportugal.pt](https://www.bportugal.pt/themes/custom/bportugal/apple-touch-icon.png) |
| TAP Air Portugal | [`tap-air-portugal.png`](../public/logos/tap-air-portugal.png) | [www.flytap.com](https://www.flytap.com/favicon/favicon.svg) |
| Trezor | [`trezor.png`](../public/logos/trezor.png) | [trezor.io](https://trezor.io/favicon/apple-touch-icon.png) |
| Trivalor | [`trivalor.png`](../public/logos/trivalor.png) | [links.trivalor.pt](https://links.trivalor.pt/Imagens/logo_tvl.png) |
| Universidade Católica Portuguesa · Porto | [`ucp-porto.png`](../public/logos/ucp-porto.png) | [porto.ucp.pt](https://porto.ucp.pt/sites/default/files/styles/original/public/2026-03/logo-ucpcrp-black-v26-v2.png?itok=qCYrm3m0) |
| Universidade da Madeira | [`universidade-da-madeira.png`](../public/logos/universidade-da-madeira.png) | [www.uma.pt](https://www.uma.pt/favicon-uma.png) |
| Universidade de Aveiro | [`universidade-de-aveiro.png`](../public/logos/universidade-de-aveiro.png) | [www.ua.pt](https://www.ua.pt/favicon/apple-touch-icon.png?v=kP34eA3ype) |
| Vila Galé | [`vila-gale.png`](../public/logos/vila-gale.png) | [d2h50f2ee3zau3.cloudfront.net](https://d2h50f2ee3zau3.cloudfront.net/app/uploads/2026/04/11152341/cropped-vg-192x192.png) |
| Vimágua | [`vimagua.png`](../public/logos/vimagua.png) | [www.vimagua.pt](https://www.vimagua.pt/imgs/favicon/apple-touch-icon.png) |
| Vorwerk Portugal | [`vorwerk-portugal.png`](../public/logos/vorwerk-portugal.png) | [www.vorwerk.com](https://www.vorwerk.com/etc.clientlibs/vorwerk/base/clientlibs/clientlib-resources/resources/images/brand/logo.svg) |
| Worten | [`worten.png`](../public/logos/worten.png) | [www.worten.es](https://www.worten.es/favicon.svg) |

## Marcas das fichas em investigação

Nos casos conjuntos, a apresentação separa as marcas revistas. A Contract Mastery mantém as iniciais até haver um logótipo verificado. Os organismos sem identificação usam um símbolo institucional genérico. O logótipo branco da CUF tem fundo azul para se ler em superfícies claras.

| Entidade | Ficheiro local | Origem da imagem |
| --- | --- | --- |
| Pizza Hut Portugal | [`pizza-hut.png`](../public/logos/pizza-hut.png) | [www.pizzahut.pt](https://www.pizzahut.pt/wp-content/uploads/2020/12/pizza-hut-favicon.png) |
| Smartex | [`smartex.png`](../public/logos/smartex.png) | [www.smartex.ai](https://www.smartex.ai/apple-touch-icon.png) |
| TopAtlântico | [`topatlantico.png`](../public/logos/topatlantico.png) | [www.topatlantico.pt](https://www.topatlantico.pt/assets/ico/apple-touch-icon.png) |
| Heymondo | [`heymondo.png`](../public/logos/heymondo.png) | [heymondo.pt](https://heymondo.pt/favicon-192.png) |
| Brico Depôt | [`brico-depot.png`](../public/logos/brico-depot.png) | [apps.apple.com](https://apps.apple.com/pt/app/brico-dep%C3%B4t/id6468678941) |
| Médis | [`medis.png`](../public/logos/medis.png) | [www.medis.pt](https://www.medis.pt/Styles/Images/System/logo-medis-mobile.svg) |
| CUF | [`cuf.png`](../public/logos/cuf.png) | [www.cuf.pt](https://www.cuf.pt/themes/custom/cuf_theme/logo.svg) |
| Ambitus | [`ambitus.png`](../public/logos/ambitus.png) | [www.ambitus.com.pt](https://www.ambitus.com.pt/images/favicon/apple-icon-180x180.png) |

## Novas imagens do registo de origem · 2 de janeiro de 2027

Os 47 PNG abaixo correspondem aos ficheiros de [brechas.es](https://github.com/midudev/brechas.es/compare/737a4b7...715626c). A existência de um logótipo não indica um incidente em Portugal.

Os brasões de [Paiporta](https://commons.wikimedia.org/wiki/File:Escut_de_Paiporta_de_fet.svg) e [Villena](https://commons.wikimedia.org/wiki/File:Escut_de_Villena.svg), de Macondo, mantêm a licença [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). O projeto de origem redimensionou as imagens. As variantes WebP geradas na compilação mantêm a mesma licença.

| Entidade | Ficheiro local | Origem da imagem |
| --- | --- | --- |
| Allianz | [`allianz.png`](../public/logos/allianz.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/allianz.png) |
| Alumbra Energía | [`alumbra.png`](../public/logos/alumbra.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/alumbra.png) |
| AMV | [`amv.png`](../public/logos/amv.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/amv.png) |
| Atrápalo | [`atrapalo.png`](../public/logos/atrapalo.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/atrapalo.png) |
| Consell Comarcal del Baix Camp | [`baixcamp.png`](../public/logos/baixcamp.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/baixcamp.png) |
| Benitatxell | [`benitatxell.png`](../public/logos/benitatxell.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/benitatxell.png) |
| Bixoto | [`bixoto.png`](../public/logos/bixoto.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/bixoto.png) |
| Castelldans | [`castelldans.png`](../public/logos/castelldans.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/castelldans.png) |
| Castilla Termal | [`castillatermal.png`](../public/logos/castillatermal.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/castillatermal.png) |
| Centro Dramático Nacional | [`centrodramaticonacional.png`](../public/logos/centrodramaticonacional.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/centrodramaticonacional.png) |
| COFRM | [`cofrm.png`](../public/logos/cofrm.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/cofrm.png) |
| Costa Serra | [`costaserra.png`](../public/logos/costaserra.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/costaserra.png) |
| Desigual | [`desigual.png`](../public/logos/desigual.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/desigual.png) |
| Ebury | [`ebury.png`](../public/logos/ebury.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/ebury.png) |
| Exalate | [`exalate.png`](../public/logos/exalate.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/exalate.png) |
| Farmaciasdirect | [`farmaciasdirect.png`](../public/logos/farmaciasdirect.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/farmaciasdirect.png) |
| FIBES | [`fibes.png`](../public/logos/fibes.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/fibes.png) |
| Foxit | [`foxit.png`](../public/logos/foxit.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/foxit.png) |
| Gameria | [`gameria.png`](../public/logos/gameria.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/gameria.png) |
| Gorgias | [`gorgias.png`](../public/logos/gorgias.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/gorgias.png) |
| GUESS | [`guess.png`](../public/logos/guess.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/guess.png) |
| Hotelinking | [`hotelinking.png`](../public/logos/hotelinking.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/hotelinking.png) |
| Industrial Copera | [`industrialcopera.png`](../public/logos/industrialcopera.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/industrialcopera.png) |
| Joyerías Sánchez | [`joyeriassanchez.png`](../public/logos/joyeriassanchez.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/joyeriassanchez.png) |
| M3 Global Research | [`m3globalresearch.png`](../public/logos/m3globalresearch.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/m3globalresearch.png) |
| Maisons du Monde | [`maisonsdumonde.png`](../public/logos/maisonsdumonde.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/maisonsdumonde.png) |
| Mazda | [`mazda.png`](../public/logos/mazda.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/mazda.png) |
| Michelin | [`michelin.png`](../public/logos/michelin.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/michelin.png) |
| Microfusa | [`microfusa.png`](../public/logos/microfusa.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/microfusa.png) |
| Mysterium VPN | [`mysterium.png`](../public/logos/mysterium.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/mysterium.png) |
| Native Instruments | [`nativeinstruments.png`](../public/logos/nativeinstruments.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/nativeinstruments.png) |
| Odeon Multicines | [`odeonmulticines.png`](../public/logos/odeonmulticines.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/odeonmulticines.png) |
| Paiporta | [`paiporta.png`](../public/logos/paiporta.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/paiporta.png) |
| Plaud | [`plaud.png`](../public/logos/plaud.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/plaud.png) |
| Properstar | [`properstar.png`](../public/logos/properstar.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/properstar.png) |
| QDivZero | [`qdivzero.png`](../public/logos/qdivzero.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/qdivzero.png) |
| RFEF | [`rfef.png`](../public/logos/rfef.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/rfef.png) |
| Sicnova | [`sicnova.png`](../public/logos/sicnova.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/sicnova.png) |
| Skello | [`skello.png`](../public/logos/skello.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/skello.png) |
| ThingsBoard | [`thingsboard.png`](../public/logos/thingsboard.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/thingsboard.png) |
| TIMP | [`timp.png`](../public/logos/timp.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/timp.png) |
| Villarreal CF | [`villarreal.png`](../public/logos/villarreal.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/villarreal.png) |
| Villena | [`villena.png`](../public/logos/villena.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/villena.png) |
| Vivaticket | [`vivaticket.png`](../public/logos/vivaticket.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/vivaticket.png) |
| Yunbit | [`yunbit.png`](../public/logos/yunbit.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/yunbit.png) |
| Zapier | [`zapier.png`](../public/logos/zapier.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/zapier.png) |
| Zoho | [`zoho.png`](../public/logos/zoho.png) | [brechas.es](https://github.com/midudev/brechas.es/blob/715626c857ab7715c044d402175d8c096f9a4409/public/logos/zoho.png) |
