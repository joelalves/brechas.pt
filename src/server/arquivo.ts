import type { Ficha } from '../data/registro.ts'

// Edição do arquivo, independente das datas das notícias e das revisões humanas.
// Cada linha representa um caso e pode reunir várias fontes sobre a mesma ocorrência.
export const edicao = '2026-12-30T09:15:01.944Z'
export const arquivo: Ficha[] = [
  {
    entidade: 'Ministério da Administração Interna',
    titulo: 'Anexo de um relatório sobre o estado de emergência revelou moradas',
    data: '2020-04-28',
    setor: 'Administração pública',
    tipo: 'Instituição',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Morada'],
    factos:
      'O Ministério da Administração Interna confirmou ao Observador que um anexo enviado ao Parlamento incluiu informação pessoal por engano. A versão disponibilizada na Internet continha duas moradas. O Ministério pediu a remoção e corrigiu o documento.',
    impacto:
      'O contexto do relatório permitia associar as moradas a medidas de saúde pública. A informação publicada não permite concluir que existisse um diagnóstico confirmado.',
    empresa:
      'Separar os anexos de uso interno dos documentos públicos e pedir a uma segunda pessoa que confira a versão final antes de a publicar.',
    utilizador: 'Evita partilhar cópias de relatórios que exponham moradas ou permitam identificar pessoas.',
    agora:
      'Se encontrares informação tua num documento público, envia a ligação ao responsável pela publicação e pede a remoção dos elementos identificativos.',
    canal: '',
    fontes: [
      'https://observador.pt/2020/04/28/governo-divulga-duas-moradas-de-infetados-ou-suspeitos-de-covid-19-relatorio-foi-entretanto-retirado-do-site-do-parlamento/',
    ],
  },
  {
    entidade: 'Município de Nelas',
    titulo: 'Informação municipal sobre casos de COVID-19 levantou dúvidas de privacidade',
    data: '2020-05-04',
    setor: 'Administração pública',
    tipo: 'Instituição',
    regiao: 'Viseu',
    certeza: 'Alcance em análise',
    risco: 'Alto',
    dados: ['Dados de saúde'],
    factos:
      'O Interior do Avesso identificou Nelas entre os municípios que retiraram informação publicada sobre pessoas infetadas. Na mesma altura, a CNPD recebeu queixas sobre a divulgação de dados pelas autarquias.',
    impacto:
      'O risco era identificar pessoas pelo contexto local. A notícia sobre Nelas não discrimina os campos publicados nem comprova a aplicação de uma coima.',
    empresa:
      'Publicar apenas totais agregados e combinar áreas ou períodos quando os grupos forem demasiado pequenos.',
    utilizador: 'Evita partilhar capturas de publicações que possam identificar doentes ou familiares.',
    agora:
      'Se uma publicação ainda te identificar, guarda a ligação e pede à autarquia que a reveja e remova os dados pessoais.',
    canal: '',
    fontes: [
      'https://interiordoavesso.pt/interior-do-avesso/covid-19-municipio-de-nelas-pode-pagar-multa-por-divulgacao-de-dados-de-infetados/',
      'https://www.dn.pt/arquivo/diario-de-noticias/infetados-queixam-se-da-divulgacao-de-dados-pessoais-por-autarquias-12110324.html',
    ],
  },
  {
    entidade: 'Ministério da Saúde',
    titulo: 'Noticiada a divulgação de dados de profissionais de saúde',
    data: '2020-07-20',
    setor: 'Saúde',
    tipo: 'Instituição',
    certeza: 'Alcance em análise',
    risco: 'Alto',
    dados: ['Nome', 'Credenciais protegidas'],
    factos:
      'O Ministério da Saúde confirmou à Lusa um ataque informático. O Pplware noticiou a circulação de nomes de profissionais e de representações protegidas de palavras-passe. A SPMS e o CNCS analisavam o caso.',
    impacto:
      'Não se sabe quantas contas estavam abrangidas. A notícia não demonstra a divulgação de processos clínicos de utentes nem de palavras-passe em texto simples.',
    empresa:
      'Exigir autenticação multifator nas contas profissionais e rever sessões e acessos após um alerta.',
    utilizador: 'Mantém a palavra-passe de trabalho separada das contas pessoais.',
    agora:
      'Se a tua conta tiver sido sinalizada, contacta o suporte da instituição e altera quaisquer palavras-passe reutilizadas.',
    canal: '',
    fontes: [
      'https://pplware.sapo.pt/informacao/ministerio-da-saude-roubados-nomes-e-passwords-em-ataque-informatico/',
      'https://observador.pt/2020/07/20/ministerio-da-saude-alvo-de-ataque-informatico/',
    ],
  },
  {
    entidade: 'Altice Portugal',
    titulo: 'Anexo enviado por engano expôs dados de profissionais do SNS 24',
    data: '2021-01-30',
    setor: 'Telecomunicações',
    tipo: 'Empresa',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['NIF', 'Cartão de Cidadão', 'Profissão', 'Nacionalidade'],
    factos:
      'A Altice confirmou que uma mensagem de rotina incluiu, por engano, um ficheiro com dados de profissionais do SNS 24. A imprensa refere 1 906 profissionais no ficheiro.',
    impacto:
      'O número de profissionais no ficheiro não indica quantos destinatários o receberam. Os dados diziam respeito aos profissionais, sem indicação de exposição de registos de utentes.',
    empresa:
      'Substituir anexos coletivos por acesso individual a um portal e sinalizar ficheiros com identificadores antes do envio.',
    utilizador:
      'Se receberes um ficheiro de terceiros, evita abri-lo ou reenviá-lo e avisa o remetente por um contacto conhecido.',
    agora:
      'Se trabalhaste no serviço nesta altura, pede à entidade que identifique os campos que te diziam respeito.',
    canal: '',
    fontes: [
      'https://www.cmjornal.pt/sociedade/amp/altice-divulga-por-engano-dados-pessoais-de-1906-profissionais-do-sns24',
      'https://zap.aeiou.pt/altice-dados-pessoais-sns24-engano-376903',
    ],
    incidente: '2021-01-29',
  },
  {
    entidade: 'Facebook',
    titulo: 'Dados de utilizadores portugueses do Facebook ficaram disponíveis na Internet',
    data: '2021-04-05',
    setor: 'Tecnologia',
    tipo: 'Empresa',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Nome', 'Telefone', 'Data de nascimento', 'Email', 'Localização'],
    factos:
      'O SAPO TEK documentou a divulgação, em abril de 2021, de dados de utilizadores de vários países, incluindo Portugal. O Facebook associou a recolha a um problema corrigido em 2019.',
    impacto:
      'A data de referência corresponde à notícia sobre a divulgação. Nem todos os perfis continham email ou os mesmos campos. A combinação de nome e telefone facilita mensagens falsas dirigidas.',
    empresa: 'Limitar a pesquisa de perfis por telefone e identificar padrões de consulta em massa.',
    utilizador:
      'Revê quem pode encontrar o teu perfil através do teu telefone e ativa a autenticação de dois fatores.',
    agora:
      'Desconfia de mensagens que usem o teu nome para pedir códigos. Confirma pedidos de amigos através de outro canal.',
    canal: '',
    fontes: [
      'https://tek.sapo.pt/noticias/internet/artigos/de-uma-vulnerabilidade-em-2019-a-fuga-de-dados-de-533-milhoes-de-utilizadores-o-novo-escandalo-do-facebook/',
    ],
  },
  {
    entidade: 'Município de Lisboa',
    titulo: 'Dados de promotores de manifestações foram comunicados a terceiros',
    data: '2021-07-01',
    setor: 'Administração pública',
    tipo: 'Instituição',
    regiao: 'Lisboa',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Identificação pessoal', 'Participação em manifestações'],
    factos:
      'A CNPD comunicou em julho de 2021 a acusação relativa à transmissão de dados pessoais de promotores de manifestações. A condenação foi objeto de decisões judiciais posteriores, divulgadas pela CNPD em 2024 e 2026.',
    impacto:
      'A identificação pode associar uma pessoa a uma causa política. O registo reúne o processo num único caso, independentemente do número de avisos de manifestação e de recursos.',
    empresa:
      'Usar um modelo de aviso externo limitado ao evento, com revisão dos campos e dos destinatários antes do envio.',
    utilizador: 'Ao entregar um aviso, pede informação sobre quem pode aceder aos teus contactos.',
    agora:
      'Pede ao município a identificação dos destinatários que receberam os teus dados e as medidas tomadas para limitar a sua utilização.',
    canal: '',
    fontes: [
      'https://www.cnpd.pt/comunicacao-publica/noticias/cnpd-acusou-municipio-de-lisboa/',
      'https://www.cnpd.pt/comunicacao-publica/noticias/tribunal-confirma-violacao-do-rgpd-pela-autarquia-de-lisboa/',
      'https://www.cnpd.pt/comunicacao-publica/noticias/tribunal-constitucional-decide-indeferir-reclamacao-do-municipio-de-lisboa/',
    ],
  },
  {
    entidade: 'Portal BASE',
    titulo: 'Contratos publicados no Portal BASE revelaram dados pessoais',
    data: '2021-10-02',
    setor: 'Administração pública',
    tipo: 'Instituição',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Morada', 'Telefone', 'Cartão de Cidadão', 'NIF', 'Assinatura'],
    factos:
      'Documentos de contratação pública acessíveis no Portal BASE continham dados pessoais de cidadãos. O Governo restringiu o acesso aos contratos na sequência da divulgação.',
    impacto:
      'Os elementos visíveis dependiam de cada documento. A exposição ocorreu no conteúdo publicado e não implica que tenham sido comprometidas contas de utilizadores.',
    empresa:
      'Gerar uma versão pública de cada contrato, remover identificadores e testar se o texto ocultado continua acessível.',
    utilizador: 'Sempre que possível, separa os documentos de identificação do texto destinado a publicação.',
    agora:
      'Se encontrares dados teus num contrato, indica a ligação e a página à entidade adjudicante e pede uma cópia pública corrigida.',
    canal: '',
    fontes: [
      'https://www.rtp.pt/noticias/pais/fuga-de-dados-pessoais-governo-bloqueia-portal-base_v1353117',
      'https://zap.aeiou.pt/portal-governo-dados-pessoais-435812',
    ],
  },
  {
    entidade: 'Impresa',
    titulo: 'Acesso a dados de assinantes do Expresso e da Opto',
    data: '2022-01-05',
    setor: 'Comunicação social',
    tipo: 'Empresa',
    certeza: 'Exposição confirmada',
    risco: 'Médio',
    dados: ['Nome', 'Email', 'Telefone'],
    factos:
      'Após o ataque de 2 de janeiro, a Impresa comunicou que terceiros acederam a dados de identificação e de contacto associados às contas de assinantes.',
    impacto:
      'A comunicação não indicava evidências de acesso às palavras-passe nem aos dados dos cartões de pagamento. Os contactos podem ser usados em falsos pedidos de renovação.',
    empresa:
      'Separar os dados de faturação dos perfis de acesso e monitorizar consultas anómalas à base de assinantes.',
    utilizador: 'Para renovar uma assinatura, entra diretamente no site do serviço.',
    agora:
      'Revê a tua subscrição na área de cliente e comunica à equipa de apoio pedidos de pagamento que não reconheças.',
    canal: '',
    fontes: [
      'https://jornaleconomico.sapo.pt/noticias/ataque-informatico-impresa-confirma-que-dados-pessoais-de-assinantes-foram-acedidos-por-hackers-827535/',
      'https://www.rtp.pt/noticias/pais/ataque-informatico-a-impresa-foi-acao-de-destruicao-e-sabotagem-massiva_n1374901',
    ],
    incidente: '2022-01-02',
  },
  {
    entidade: 'Direção-Geral da Saúde · SINAVE',
    titulo: 'Dados de identificação ficaram expostos no SINAVE',
    data: '2022-09-05',
    setor: 'Saúde',
    tipo: 'Instituição',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Nome', 'Morada', 'Telefone', 'Data de nascimento', 'NIF'],
    factos:
      'O Sistema Nacional de Vigilância Epidemiológica deixou acessível sem autorização informação de identificação e contacto. Segundo a imprensa, o CNCS tomou conhecimento da falha em março e indicou que esta foi corrigida.',
    impacto:
      'A exposição dos campos descritos não permite determinar quantas pessoas tiveram os seus dados consultados. As notícias não demonstram uma divulgação generalizada de diagnósticos.',
    empresa:
      'Exigir autorização em cada consulta de dados pessoais e verificar regularmente os limites de acesso de cada perfil.',
    utilizador: 'Confirma a origem de pedidos de atualização de dados de saúde através dos canais do SNS.',
    agora:
      'Se receberes contactos suspeitos com o teu NIF ou a tua data de nascimento, não forneças novos dados e informa a entidade de saúde.',
    canal: '',
    fontes: [
      'https://www.sabado.pt/portugal/detalhe/plataforma-onde-sao-registados-casos-de-covid-19-expos-dados-pessoais',
      'https://postal.pt/nacional/falha-em-plataforma-da-direcao-geral-da-saude-expos-dados-detalhados-dos-portugueses/',
    ],
  },
  {
    entidade: 'Município de Setúbal',
    titulo: 'CNPD identificou falhas na proteção de dados de refugiados',
    data: '2022-11-16',
    setor: 'Administração pública',
    tipo: 'Instituição',
    regiao: 'Setúbal',
    certeza: 'Exposição por confirmar',
    risco: 'Alto',
    dados: ['Dados de acolhimento'],
    factos:
      'A CNPD comunicou uma sanção ao Município de Setúbal pelo tratamento de dados de refugiados ucranianos. A decisão identifica problemas no controlo do acesso, transporte e conservação da informação.',
    impacto:
      'A decisão documenta falhas de confidencialidade. Não demonstra, por si só, a divulgação pública das fichas nem a entrega de dados a autoridades estrangeiras.',
    empresa:
      'Restringir o acesso aos técnicos autorizados e registar a consulta e a transferência dos processos de acolhimento.',
    utilizador:
      'Confirma a identificação da instituição de apoio antes de enviar documentos pelo telemóvel ou por email.',
    agora:
      'Se usaste o serviço, pede informação sobre quem recebeu os teus documentos e durante quanto tempo serão conservados.',
    canal: '',
    fontes: [
      'https://www.cnpd.pt/comunicacao-publica/noticias/cnpd-aplica-primeira-sancao-por-falta-de-epd/',
      'https://www.mun-setubal.pt/wp-content/uploads/2025/09/Delib-AM-002_-Relatorio-CEFCCSMARUS.pdf#page=44',
    ],
  },
  {
    entidade: 'Universidade Católica Portuguesa · Porto',
    titulo: 'Divulgação de dados da comunidade académica e de clientes no Porto',
    data: '2022-12-21',
    setor: 'Educação',
    tipo: 'Instituição',
    regiao: 'Porto',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Nome', 'Email', 'Telefone', 'Morada', 'Documento de identificação', 'Passaporte'],
    factos:
      'A Universidade Católica Portuguesa confirmou acessos ilegítimos e a divulgação de dados pessoais na sequência do incidente que afetou o campus do Porto a 30 de novembro.',
    impacto:
      'A universidade identificou várias categorias de dados, entre elas números de identificação e passaportes. Os dados variam entre pessoas e o universo afetado não estava fechado no comunicado.',
    empresa:
      'Separar os arquivos de identificação dos serviços académicos de uso corrente e limitar a cópia de documentos.',
    utilizador: 'Utiliza apenas a plataforma académica oficial para enviar documentos de matrícula.',
    agora:
      'Contacta os serviços da universidade para saber que dados teus podem estar em causa e confirma por telefone pedidos de substituição de documentos.',
    canal: '',
    fontes: [
      'https://m.porto.ucp.pt/pt/central-noticias/comunicado-sobre-incidente-ciberseguranca-21-dezembro-2022',
    ],
    incidente: '2022-11-30',
  },
  {
    entidade: 'Segurança Social',
    titulo: 'Confirmada a exposição de nomes de trabalhadores da Segurança Social',
    data: '2023-01-11',
    setor: 'Administração pública',
    tipo: 'Instituição',
    certeza: 'Exposição confirmada',
    risco: 'Médio',
    dados: ['Nome'],
    factos:
      'Em audição parlamentar de janeiro, a presidente do Instituto de Informática confirmou a exposição de nomes de cerca de 14 mil trabalhadores. O ataque tinha sido comunicado em novembro de 2022.',
    impacto:
      'A confirmação refere-se aos trabalhadores. Segundo a responsável, os dados pessoais dos cidadãos e contribuintes não foram comprometidos. A ficha conta no ano da confirmação pública do alcance.',
    empresa:
      'Limitar a consulta em massa do diretório de pessoal e monitorizar a extração de listas internas.',
    utilizador: 'Verifica pedidos recebidos em nome de colegas usando o diretório interno.',
    agora:
      'Se alguém invocar o teu nome ou função para pedir credenciais, informa a equipa de segurança do serviço.',
    canal: '',
    fontes: [
      'https://rr.pt/noticia/pais/2023/01/11/seguranca-social-confirma-ciberataque-expos-nomes-de-14-mil-trabalhadores/315428/',
      'https://tek.sapo.pt/noticias/internet/artigos/cnpd-foi-notificada-de-violacao-de-dados-pessoais-no-ataque-informatico-a-seguranca-social/',
    ],
  },
  {
    entidade: 'SESARAM',
    titulo: 'Madeira avaliou o risco para dados pessoais após ataque ao serviço regional de saúde',
    data: '2023-08-07',
    setor: 'Saúde',
    tipo: 'Instituição',
    regiao: 'Madeira',
    certeza: 'Exposição por confirmar',
    risco: 'Por avaliar',
    dados: ['Dados por especificar'],
    factos:
      'Na sequência do ataque ao Serviço de Saúde da Região Autónoma da Madeira, a direção regional de cibersegurança admitiu a possibilidade de extravio de dados pessoais.',
    impacto:
      'O responsável distinguiu esse risco da situação dos dados clínicos, que indicou estarem preservados. A notícia não confirma a saída de dados de utentes.',
    empresa:
      'Manter cópias de segurança testadas e registar separadamente acessos a dados de atendimento e a processos clínicos.',
    utilizador: 'Confirma alterações de consultas através dos números habituais da unidade de saúde.',
    agora:
      'Se alguém te pedir pagamentos ou credenciais para remarcar uma consulta, interrompe o contacto e liga para a unidade.',
    canal: '',
    fontes: [
      'https://madeira.rtp.pt/sociedade/ciberataque-dados-clinicos-preservados-dados-pessoais-podem-ter-sido-extraviados-audio/',
    ],
  },
  {
    entidade: 'Município de Gondomar',
    titulo: 'Município comunicou o roubo de dados após o ataque de setembro',
    data: '2023-10-17',
    setor: 'Administração pública',
    tipo: 'Instituição',
    regiao: 'Porto',
    certeza: 'Exposição confirmada',
    risco: 'Muito alto',
    dados: [
      'Nome',
      'Documento de identificação',
      'Morada',
      'Dados de saúde',
      'Dados fiscais',
      'Conta bancária',
      'Imagem',
    ],
    factos:
      'A Câmara de Gondomar informou que houve subtração de informação e enumerou dados pessoais envolvidos, entre eles elementos de identificação, de saúde, fiscais e bancários.',
    impacto:
      'A autarquia não especificou quais os registos de cada munícipe abrangidos. Diferentes serviços municipais guardam categorias de informação distintas.',
    empresa:
      'Separar os dados dos vários serviços, rever as permissões por função e criar alertas de transferência anómala.',
    utilizador:
      'Confirma alterações de IBAN e pedidos de pagamento através dos contactos habituais do município.',
    agora:
      'Pede esclarecimentos sobre o serviço em que tens dados registados. Se detetares movimentos bancários desconhecidos, contacta o banco de imediato.',
    canal: '',
    fontes: [
      'https://www.cm-gondomar.pt/comunicado-17-de-outubro-de-2023/',
      'https://www.cm-gondomar.pt/comunicado-de-27-de-setembro-de-2023/',
    ],
    incidente: '2023-09-27',
  },
  {
    entidade: 'Vila Galé',
    titulo: 'Grupo hoteleiro avisou clientes sobre um incidente nos dados de reservas',
    data: '2024-03-19',
    setor: 'Turismo',
    tipo: 'Empresa',
    certeza: 'Alcance em análise',
    risco: 'Médio',
    dados: ['Nome', 'Email', 'Morada'],
    factos:
      'O Vila Galé informou a Lusa de um incidente no início de março e contactou clientes potencialmente abrangidos. A informação em causa podia incluir nome, email e morada de faturação.',
    impacto:
      'O grupo excluiu dados bancários e de pagamento. Quem conhece uma reserva pode tentar imitar uma mensagem legítima do hotel.',
    empresa:
      'Restringir a consulta de reservas aos estabelecimentos e equipas responsáveis e auditar exportações.',
    utilizador:
      'Efetua pagamentos através do canal onde reservaste a estadia e verifica pedidos inesperados de caução.',
    agora:
      'Confirma diretamente com o hotel qualquer mensagem que ameace cancelar a reserva se não introduzires de novo os dados do cartão.',
    canal: '',
    fontes: [
      'https://madeira.rtp.pt/sociedade/vila-gale-regista-incidente-de-dados-e-avisa-clientes-afetados/',
      'https://www.dnoticias.pt/2024/3/20/398411-vila-gale-regista-incidente-de-dados-e-avisa-clientes-afectados/',
    ],
  },
  {
    entidade: 'Serviços Partilhados do Ministério da Saúde',
    titulo: 'Acessos ilegítimos a plataformas de saúde atingiram médicos e utentes',
    data: '2024-07-10',
    setor: 'Saúde',
    tipo: 'Instituição',
    certeza: 'Exposição confirmada',
    risco: 'Muito alto',
    dados: ['Dados de saúde', 'Identificação pessoal'],
    factos:
      'Na operação divulgada em julho de 2024, a Polícia Judiciária identificou acessos a dados de médicos e doentes e a emissão de prescrições indevidas. Em 2025, o Ministério Público comunicou uma acusação relativa aos acessos a plataformas de saúde e da Segurança Social.',
    impacto:
      'A investigação abrangeu vários serviços. A ficha agrupa os acessos relacionados, sem multiplicar o caso por plataforma, prescrição ou fase do processo. Uma acusação não é uma condenação.',
    empresa:
      'Exigir autenticação forte nas aplicações de prescrição e alertar para acessos a utentes sem relação assistencial com o profissional.',
    utilizador:
      'Consulta as tuas prescrições no canal oficial do SNS e mantém os códigos de dispensa privados.',
    agora:
      'Se encontrares uma receita ou registo inesperado, contacta a tua unidade de saúde para pedir uma verificação.',
    canal: '',
    fontes: [
      'https://www.policiajudiciaria.pt/operacao-pinkspm-tres-detencoes-por-acesso-ilegitimo-a-plataformas-da-spms/',
      'https://www.dn.pt/sociedade/desmantelado-grupo-que-acedia-a-dados-medicos-e-a-seguranca-social-direta-obteve-receitas-medicas-e-certificados-de-obito',
      'https://pgreg-lisboa.ministeriopublico.pt/destaque/acesso-ilegitimo-falsidade-informatica-burla-qualificada-extorsao-acusacao-mp-diap-de',
    ],
  },
  {
    entidade: 'El Corte Inglés',
    titulo: 'Acesso a dados de titulares do cartão El Corte Inglés em Portugal',
    data: '2025-03-03',
    setor: 'Retalho',
    tipo: 'Empresa',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Identificação pessoal', 'Contactos', 'Número de cartão de loja'],
    factos:
      'O Jornal de Negócios identificou clientes em Portugal entre os afetados por um acesso não autorizado a dados de titulares do cartão da loja. A empresa informou que conteve o incidente.',
    impacto:
      'As informações incluíam elementos de identificação, contactos e números de cartões da loja. Estes elementos podem ser usados em tentativas de fraude por telefone.',
    empresa:
      'Limitar o acesso dos prestadores aos dados de cartões e ocultar parte do número nas consultas correntes.',
    utilizador: 'Ativa alertas de movimentos e não transmitas códigos de autorização a quem te telefonar.',
    agora:
      'Revê os movimentos do cartão e, se encontrares uma operação que desconheces, contacta o emissor pelo número oficial.',
    canal: '',
    fontes: [
      'https://www.jornaldenegocios.pt/empresas/comercio/detalhe/el-corte-ingles-alvo-de-acesso-nao-autorizado-a-dados-de-cartoes-de-clientes',
      'https://marketeer.sapo.pt/el-corte-ingles-alvo-de-roubo-de-dados-alerta-clientes-sobre-phishing/',
    ],
  },
  {
    entidade: 'Infraestruturas de Portugal',
    titulo: 'Endereços de candidatos ficaram visíveis num processo de recrutamento',
    data: '2025-05-13',
    setor: 'Transportes',
    tipo: 'Empresa',
    certeza: 'Exposição confirmada',
    risco: 'Médio',
    dados: ['Email'],
    factos:
      'A Infraestruturas de Portugal confirmou ao ECO uma falha que tornou visíveis endereços de email de candidatos. A empresa comunicou o incidente à CNPD e avisou os visados.',
    impacto:
      'O ECO identificou pelo menos 300 endereços. A exposição permite associar esses contactos a uma candidatura, sem indicar acesso aos currículos.',
    empresa:
      'Enviar comunicações de recrutamento individualmente e bloquear mensagens coletivas com destinatários externos visíveis.',
    utilizador: 'Confirma os convites para entrevista através do canal de recrutamento que utilizaste.',
    agora:
      'Se receberes contactos suspeitos sobre a vaga, informa a equipa de recrutamento. Evita reencaminhar a lista de candidatos.',
    canal: '',
    fontes: [
      'https://eco.sapo.pt/2025/05/13/erro-em-processo-de-recrutamento-na-ip-expoe-emails-de-centenas-de-candidatos/',
    ],
  },
  {
    entidade: 'Louis Vuitton',
    titulo: 'Clientes em Portugal receberam um aviso sobre acesso a dados pessoais',
    data: '2025-07-22',
    setor: 'Retalho',
    tipo: 'Empresa',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Nome', 'Telefone', 'Email', 'Morada', 'Data de nascimento', 'Histórico de compras'],
    factos:
      'O Observador consultou um aviso enviado a clientes em Portugal a 15 de julho. A marca confirmou que terceiros acederam a informação de clientes sem autorização.',
    impacto:
      'A lista de dados potencialmente abrangidos inclui contactos, data de nascimento, histórico de compras e preferências. Os campos podem variar de cliente para cliente.',
    empresa:
      'Separar os ficheiros de contactos dos perfis comerciais e limitar os períodos de conservação das preferências.',
    utilizador:
      'Não confirmes moradas ou dados de pagamento em mensagens inesperadas, mesmo que refiram uma compra real.',
    agora:
      'Se receberes uma mensagem sobre uma entrega ou devolução, consulta diretamente a encomenda ou contacta a loja.',
    canal: '',
    fontes: [
      'https://observador.pt/2025/07/22/louis-vuitton-alvo-de-ataque-informatico-dados-de-clientes-em-portugal-foram-expostos/',
    ],
  },
  {
    entidade: 'SPIN · Banco de Portugal',
    titulo: 'Acesso a IBAN de clientes de vários bancos',
    data: '2025-09-19',
    setor: 'Finanças',
    tipo: 'Instituição',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['IBAN'],
    factos:
      'O Banco de Portugal confirmou à Renascença que uma fragilidade associada ao serviço de transferências permitiu obter IBAN completos. Clientes de várias instituições foram afetados.',
    impacto:
      'Segundo o supervisor, o incidente não resultou em operações financeiras. Embora a notícia mencione vários bancos, o registo contabiliza apenas um incidente.',
    empresa:
      'Mostrar apenas os elementos necessários à confirmação da transferência e acompanhar padrões anómalos de consultas entre instituições.',
    utilizador: 'Não transmitas códigos de autorização a um interlocutor por este conhecer o teu IBAN.',
    agora:
      'Verifica os débitos diretos e comunica movimentos que não reconheças ao teu banco através da aplicação ou de um contacto oficial.',
    canal: '',
    fontes: [
      'https://rr.pt/noticia/economia/2025/09/19/caixa-geral-de-depositos-e-novo-banco-alvo-de-acesso-ilegal-ao-iban-de-clientes/440456/',
      'https://zap.aeiou.pt/acesso-ilegal-dados-bancos-701785',
    ],
  },
  {
    entidade: 'Serviço Nacional de Saúde',
    titulo: 'PJ comunicou acessos indevidos a registos de mais de 100 mil utentes',
    data: '2026-05-25',
    setor: 'Saúde',
    tipo: 'Instituição',
    certeza: 'Exposição confirmada',
    risco: 'Muito alto',
    dados: ['Registos de utentes'],
    factos:
      'A Polícia Judiciária informou que a consulta indevida de dados de utentes atingiu mais de 100 mil pessoas em todo o país, incluindo as ilhas. A CNPD recebeu participações sobre o caso.',
    impacto:
      'A investigação referida pelas fontes abrangeu adultos e menores. O número de pessoas divulgado pela PJ não identifica os campos consultados em cada ficha.',
    empresa:
      'Exigir autenticação forte, verificar a relação assistencial em cada consulta e detetar pesquisas de volume anormal.',
    utilizador: 'Entra diretamente no portal ou na aplicação SNS 24 e mantém privados os códigos de acesso.',
    agora:
      'Se detetares uma consulta aos teus dados que não reconheces, pede esclarecimento à unidade de saúde, indicando a data do acesso.',
    canal: '',
    fontes: [
      'https://eco.sapo.pt/2026/05/25/acesso-indevido-a-dados-do-sns-atinge-mais-de-100-000-vitimas-de-todo-o-pais/',
      'https://rr.pt/noticia/pais/2026/05/25/roubados-dados-de-mais-de-100-mil-utentes-do-sns-diz-judiciaria/472104/',
      'https://observador.pt/2026/05/26/cnpd-recebeu-centenas-de-participacoes-sobre-acesso-indevido-a-dados-do-sns-e-denunciou-crimes-ao-mp/',
    ],
  },
  {
    entidade: 'Metro Mondego',
    titulo: 'Operadora alertou para possível cópia de dados de passes personalizados',
    data: '2026-07-26',
    setor: 'Transportes',
    tipo: 'Empresa',
    regiao: 'Coimbra',
    certeza: 'Alcance em análise',
    risco: 'Alto',
    dados: [
      'Nome',
      'Data de nascimento',
      'Morada',
      'Telefone',
      'Fotografia',
      'NIF',
      'Documento de identificação',
      'Utilização do passe',
    ],
    factos:
      'A Metro Mondego informou que era provável que tivessem sido copiados dados associados a passes personalizados, incluindo os de menores. O incidente foi detetado em 6 de julho.',
    impacto:
      'A operadora excluiu os pagamentos com cartão. Os dados de identificação, a fotografia e a informação de utilização do passe figuram entre os elementos potencialmente afetados.',
    empresa:
      'Separar os dados de identificação do histórico de validações e eliminar cópias de documentos quando deixarem de ser necessárias.',
    utilizador: 'Trata das renovações através dos pontos de atendimento ou do canal oficial da operadora.',
    agora:
      'Se tens um passe personalizado, verifica com a Metro Mondego pedidos inesperados de documentos ou de atualização de pagamento.',
    canal: '',
    fontes: [
      'https://observador.pt/2026/07/26/dados-pessoais-poderao-ter-sido-copiados-durante-ataque-informatico-a-metro-mondego/',
      'https://www.ciberseguranca.pt/tem-passe-da-metro-mondego-os-seus-dados-podem-estar-nas-maos-erradas/',
    ],
    detecao: '2026-07-06',
  },
  {
    entidade: 'Universidade de Aveiro',
    titulo: 'Acesso a sistemas e a contas de correio da Universidade de Aveiro',
    data: '2026-07-29',
    setor: 'Educação',
    tipo: 'Instituição',
    regiao: 'Aveiro',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Email', 'Correspondência eletrónica'],
    factos:
      'A universidade comunicou o acesso indevido a sistemas e a exposição de dados pessoais e institucionais. O reitor referiu que apenas algumas contas de correio eletrónico foram comprometidas.',
    impacto:
      'As mensagens e os anexos variam entre contas. A comunicação não permite concluir que todos os estudantes e trabalhadores tenham sido afetados.',
    empresa:
      'Exigir autenticação multifator no correio e alertar os titulares para novos acessos e regras de reencaminhamento.',
    utilizador:
      'Usa uma palavra-passe exclusiva e confirma com os serviços académicos quaisquer alterações no pagamento de propinas.',
    agora:
      'Se recebeste um aviso, revê sessões e reencaminhamentos de email e comunica alterações inesperadas ao suporte da universidade.',
    canal: '',
    fontes: [
      'https://observador.pt/2026/07/29/universidade-de-aveiro-sofreu-ataque-informatico-contas-de-e-mail-violadas-e-dados-pessoais-expostos/',
      'https://www.rtp.pt/noticias/economia/equipa-de-resposta-a-incidentes-de-ciberseguranca-notificada-a-20-julho-de-ocorrencia-na-universidade-de-aveiro_n1756821',
    ],
  },
  {
    entidade: 'Trezor',
    titulo: 'Aviso sobre dados de encomendas geridas pela ShipMonk incluiu Portugal',
    data: '2026-08-13',
    setor: 'Tecnologia',
    tipo: 'Empresa',
    certeza: 'Alcance em análise',
    risco: 'Alto',
    dados: ['Nome', 'Email', 'Telefone', 'Morada', 'Número de encomenda'],
    factos:
      'A Trezor anunciou um acesso indevido a dados no prestador de logística ShipMonk. O aviso incluiu Portugal entre os destinos de encomendas recebidas entre 10 de maio e 8 de agosto de 2026.',
    impacto:
      'A extensão dos dados varia por encomenda. Não foi indicado um total específico para Portugal. Os contactos e dados de envio podem facilitar tentativas de fraude dirigidas.',
    empresa:
      'Partilhar apenas os dados de entrega estritamente necessários e confirmar a sua eliminação pelo prestador após o prazo de conservação.',
    utilizador:
      'Ignora pedidos de códigos ou segredos de recuperação em mensagens de apoio técnico ou de transporte.',
    agora:
      'Verifica a comunicação na página oficial da Trezor e desconfia de supostos avisos de segurança por carta, telefone ou email.',
    canal: '',
    fontes: [
      'https://trezor.io/blog/news/recent-customer-data-exposed-in-shipping-provider-incident',
      'https://threat.pt/pt/ciberataques/trezor-2026-08',
    ],
    fornecedor: 'ShipMonk',
  },
  {
    entidade: 'SMAS de Sintra',
    titulo: 'Formulários dos SMAS de Sintra expuseram dados de alguns clientes',
    data: '2026-11-12',
    setor: 'Água e ambiente',
    tipo: 'Instituição',
    regiao: 'Lisboa',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Nome', 'Contactos', 'Morada', 'NIF', 'Documento de identificação', 'IBAN'],
    factos:
      'Os Serviços Municipalizados de Água e Saneamento de Sintra confirmaram a exposição de dados de parte dos clientes e o contacto individual com os afetados. A informação estava associada a formulários do site.',
    impacto:
      'Os campos variam conforme o pedido submetido e podiam incluir o IBAN. Segundo os SMAS, a maioria dos clientes não foi atingida.',
    empresa:
      'Reduzir os campos bancários nos formulários, limitar a retenção dos pedidos e controlar alterações ao site.',
    utilizador: 'Confirma instruções de pagamento através da tua fatura ou do balcão digital habitual.',
    agora:
      'Revê os débitos diretos e comunica ao banco qualquer movimento que não reconheças. Em caso de dúvida, confirma o aviso com os SMAS.',
    canal: '',
    fontes: [
      'https://observador.pt/2026/11/12/servicos-municipalizados-de-agua-e-saneamento-de-sintra-alvo-de-ataque-informatico-que-expos-dados-de-alguns-clientes/',
      'https://www.ciberseguranca.pt/preencheu-um-formulario-nos-smas-de-sintra-o-seu-iban-pode-ter-sido-copiado/',
    ],
  },
  {
    entidade: 'ADENE',
    titulo: 'ADENE avaliou possível acesso a dados no sistema de certificação energética',
    data: '2026-11-23',
    setor: 'Energia',
    tipo: 'Instituição',
    certeza: 'Exposição por confirmar',
    risco: 'Por avaliar',
    dados: ['Dados por especificar'],
    factos:
      'A Agência para a Energia comunicou uma intrusão e suspendeu temporariamente o acesso ao sistema de certificação energética dos edifícios. A 25 de novembro anunciou a reposição do portal.',
    impacto:
      'O aviso admitia a possibilidade de acesso indevido a dados pessoais, sem o confirmar. O restabelecimento do serviço não esclarece o alcance sobre os dados.',
    empresa:
      'Separar os perfis de acesso de peritos e requerentes e manter registos de consulta e exportação de certificados.',
    utilizador: 'Abre o portal a partir do endereço oficial da ADENE ao consultar o certificado do imóvel.',
    agora:
      'Confirma com a agência ou com o teu perito qualquer mensagem que peça novas credenciais ou pagamentos para reativar o certificado.',
    canal: '',
    fontes: [
      'https://www.adene.pt/adene-alvo-de-ataque-informatico-suspende-temporariamente-o-acesso-ao-sce/',
      'https://www.adene.pt/reposicao-do-portal-do-sistema-de-certificacao-energetica-dos-edificios/',
    ],
  },
  {
    entidade: 'Jogos Santa Casa',
    titulo: 'Jogos Santa Casa confirmaram exposição de dados de parte dos apostadores',
    data: '2026-12-12',
    setor: 'Jogos sociais',
    tipo: 'Instituição',
    certeza: 'Exposição confirmada',
    risco: 'Por avaliar',
    dados: ['Dados por especificar'],
    factos:
      'A Santa Casa da Misericórdia informou que o incidente detetado a 10 de dezembro no portal e na aplicação expôs dados pessoais de uma parte dos apostadores.',
    impacto:
      'Segundo o comunicado, os dados das apostas, os saldos e os prémios ficaram salvaguardados. O aviso enviado a todos os utilizadores registados não significa que todos tenham sido afetados.',
    empresa:
      'Separar os perfis pessoais dos movimentos de jogo, acompanhar acessos fora do padrão e notificar as contas atingidas.',
    utilizador: 'Usa uma palavra-passe exclusiva e evita ligações enviadas em mensagens sobre prémios.',
    agora:
      'Entra diretamente na área reservada, segue os procedimentos de segurança comunicados pelo operador e revê a atividade da conta.',
    canal: '',
    fontes: [
      'https://www.rtp.pt/noticias/pais/dados-de-pequena-fracao-de-apostadores-foram-expostos-no-ciberataque-aos-jogos-santa-casa_n1785027',
      'https://observador.pt/2026/12/12/ciberataque-aos-jogos-santa-casa-expos-dados-de-pequena-fracao-de-apostadores/',
    ],
    detecao: '2026-12-10',
  },
  {
    entidade: 'ACES Entre Douro e Vouga II · Aveiro Norte',
    titulo: 'Tribunal deu como provada a partilha de dados de 860 grávidas',
    data: '2026-12-17',
    setor: 'Saúde',
    tipo: 'Instituição',
    regiao: 'Aveiro',
    certeza: 'Exposição confirmada',
    risco: 'Muito alto',
    dados: ['Nome', 'Contactos', 'Dados de saúde'],
    factos:
      'O Ministério Público divulgou uma sentença de primeira instância sobre a cedência de dados de grávidas a uma representante comercial. Os factos decorreram entre outubro de 2019 e abril de 2020. À data da nota, a decisão ainda admitia recurso.',
    impacto:
      'Foram partilhados nomes, contactos e datas previstas de parto. O registo reúne as 860 pessoas num único caso, com a data da comunicação da sentença.',
    empresa:
      'Auditar acessos a processos clínicos sem relação assistencial e investigar padrões de consulta associados a contactos comerciais.',
    utilizador: 'Pede a quem te fizer uma proposta comercial que indique como obteve os teus dados.',
    agora:
      'Se suspeitas de utilização indevida de informação de saúde, guarda a data e o contacto e solicita uma análise à unidade que acompanhou a gravidez.',
    canal: '',
    fontes: [
      'https://pgreg-porto.ministeriopublico.pt/destaque/corrupcao-violacao-do-dever-de-sigilo-condenacao-em-1-instancia-ministerio-publico-na',
      'https://observador.pt/2026/12/17/duas-enfermeiras-condenadas-por-cederem-dados-pessoais-de-centenas-de-gravidas/',
      'https://rr.pt/noticia/pais/2026/12/17/duas-enfermeiras-condenadas-na-feira-por-cederem-dados-pessoais-de-centenas-de-gravidas/498008/',
    ],
  },
  {
    entidade: 'Vorwerk Portugal',
    titulo: 'Dados de clientes e agentes das marcas Bimby e Kobold foram expostos',
    data: '2026-12-17',
    setor: 'Retalho',
    tipo: 'Empresa',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: ['Morada', 'NIF', 'Telefone', 'Email'],
    factos:
      'A Vorwerk Portugal comunicou um ataque a um sistema local e a exposição de dados de clientes e agentes comerciais. Segundo a imprensa, a empresa retirou uma aplicação de funcionamento e notificou o CNCS.',
    impacto:
      'Os dados mencionados incluem contactos e identificadores fiscais. A contagem de registos divulgada pela imprensa não permite saber quantas pessoas distintas foram afetadas.',
    empresa:
      'Separar os acessos de agentes dos ficheiros gerais de clientes e limitar a exportação de históricos comerciais.',
    utilizador:
      'Confirma visitas de assistência e campanhas comerciais junto do agente que conheces ou do apoio oficial.',
    agora:
      'Se receberes uma mensagem sobre reparações ou garantias, não envies dados de pagamento antes de confirmares o pedido com a marca.',
    canal: '',
    fontes: [
      'https://rr.pt/noticia/pais/2026/12/17/lamentamos-profundamente-ciberataque-a-bimby-rouba-milhoes-de-dados-de-clientes/497989/',
      'https://executivedigest.sapo.pt/bimby-confirma-ciberataque-em-portugal-pede-desculpa-aos-clientes-e-alerta-para-possiveis-tentativas-de-fraude/',
    ],
  },
  {
    entidade: 'Vimágua',
    titulo: 'Vimágua comunicou atividade maliciosa num servidor com dados de clientes',
    data: '2026-12-21',
    setor: 'Água e ambiente',
    tipo: 'Empresa',
    regiao: 'Braga',
    certeza: 'Exposição por confirmar',
    risco: 'Médio',
    dados: ['Nome', 'Contactos'],
    factos:
      'A empresa identificou atividade maliciosa entre 9 e 10 de dezembro em servidores que incluíam dados de clientes. Informou que investigou a situação e reforçou a segurança.',
    impacto:
      'A Vimágua não conseguiu confirmar nem excluir a consulta ou a extração indevida de nomes e contactos. Este caso fica fora do total de exposições confirmadas.',
    empresa:
      'Isolar os serviços afetados, conservar registos de acesso e verificar a movimentação de dados antes de repor ligações.',
    utilizador: 'Confirma cobranças pelo balcão ou pelo contacto habitual da empresa de água.',
    agora:
      'Se alguém invocar o incidente para pedir dados pessoais, termina a chamada e verifica o pedido com a Vimágua.',
    canal: '',
    fontes: [
      'https://vimagua.pt/n/i/1045',
      'https://diariopme.pt/braga/general/vimagua-confirma-incidente-de-ciberseguranca-e-alerta-para-risco-de-fraude',
    ],
  },
  {
    entidade: 'CINEL',
    titulo: 'CINEL confirmou a cópia de dados e documentos de formação',
    data: '2026-12-23',
    setor: 'Educação',
    tipo: 'Instituição',
    certeza: 'Exposição confirmada',
    risco: 'Alto',
    dados: [
      'Nome',
      'Data de nascimento',
      'Morada',
      'Email',
      'Telefone',
      'Documento de identificação',
      'NIF',
      'NISS',
      'IBAN',
      'Histórico de formação',
    ],
    factos:
      'O CINEL notificou a CNPD a 22 de dezembro. Na atualização do dia seguinte, confirmou a cópia não autorizada de informação do portal de formação e de documentos digitalizados associados às inscrições.',
    impacto:
      'Entre os elementos que podem constar dos processos estão documentos de identificação e dados bancários. As categorias variam em função da inscrição e dos documentos entregues.',
    empresa:
      'Separar comprovativos bancários dos dados de inscrição, limitar o acesso aos anexos e apagar documentos cujo prazo de conservação terminou.',
    utilizador: 'Entrega comprovativos apenas pelo canal confirmado pela entidade formadora.',
    agora:
      'Se recebeste um aviso, confirma com o CINEL que documentos estavam no teu processo e verifica movimentos e alterações de IBAN.',
    canal: '',
    fontes: [
      'https://w3.cinel.pt/incidente-de-seguranca/',
      'https://threat.pt/pt/ciberataques/cinel-2026-12',
    ],
  },
  {
    entidade: 'IKEA',
    titulo: 'Avaliações de produtos podem ter exposto dados de clientes em Portugal',
    data: '2026-12-23',
    setor: 'Retalho',
    tipo: 'Empresa',
    certeza: 'Alcance em análise',
    risco: 'Médio',
    dados: ['Nome', 'Email', 'Informação de encomenda'],
    factos:
      'Um prestador que geria avaliações de produtos sofreu um incidente. A IKEA avisou clientes que tinham avaliado produtos ou recebido convites para o fazer em 2024 ou antes. O aviso incluiu Portugal.',
    impacto:
      'Poderão estar envolvidos o nome ou alcunha, o email e informação da encomenda associada. As fontes não quantificam o impacto em Portugal.',
    empresa:
      'Usar referências de encomenda específicas para avaliações e definir prazos de eliminação com o prestador.',
    utilizador:
      'Confirma os convites para avaliar produtos pela área de cliente e evita fornecer informação de pagamento.',
    agora:
      'Se receberes uma oferta de reembolso ligada a uma avaliação, confirma-a diretamente com o apoio da IKEA.',
    canal: '',
    fontes: [
      'https://www.record.pt/fora-de-campo/detalhe/ciberataque-na-ikea-fuga-de-dados-pode-ter-afetado-clientes-em-portugal',
      'https://executivedigest.sapo.pt/ciberataque-a-fornecedor-da-ikea-pode-ter-exposto-dados-de-clientes-em-portugal-veja-quem-esta-em-risco-e-que-informacao-foi-afetada/',
      'https://observador.pt/2026/12/21/ciberataque-a-fornecedor-do-grupo-ikea-expoe-dados-pessoais-de-clientes/',
    ],
    fornecedor: 'Prestador de avaliações de produtos',
  },
  {
    entidade: 'CCDR Centro',
    titulo: 'Grupo Wasp alega ataque de ransomware à CCDRC sem confirmação independente',
    data: '2026-12-29',
    setor: 'Administração pública',
    tipo: 'Instituição',
    emInvestigacao: 'sim',
    certeza: 'Exposição por confirmar',
    risco: 'Por avaliar',
    dados: ['Dados por especificar'],
    factos:
      'Em 29 de dezembro de 2026, o RansomFeed registou uma alegação atribuída ao grupo Wasp sobre a Comissão de Coordenação e Desenvolvimento Regional do Centro, I. P. (CCDRC). A data corresponde à divulgação da alegação. O registo 41572, a mensagem do RansomFeedNews e a referência do Cybermonit remetem para a mesma alegação.',
    impacto:
      'As fontes consultadas não confirmam um ataque nem a exposição de dados pessoais. Desconhecem-se a data de um eventual incidente, os tipos de dados e o número de pessoas que poderiam ter sido afetadas.',
    empresa:
      'Verificar os registos de segurança e preservar os elementos necessários à análise. Se houver impacto confirmado, explicar às pessoas afetadas que dados estão em causa e como obter apoio.',
    utilizador:
      'Desconfia de mensagens que invoquem este alerta para pedir documentos, pagamentos ou códigos de acesso.',
    agora:
      'Consulta os avisos no site da CCDR Centro.\nSe receberes um pedido em nome da instituição, confirma a sua origem pelos contactos oficiais.',
    canal: 'https://www.ccdrc.pt/pt/contactos/contactos-ccdr-centro-2/',
    fontes: [
      'https://ransomfeed.it/index.php?page=post_details&id_post=41572',
      'https://t.me/RansomFeedNews/18630',
      'https://cybermonit.com/en/ransomware/victims/ccdrc-61af5c60d98a',
    ],
  },
  {
    "entidade": "Repsol Portugal",
    "titulo": "Extração de dados de clientes de eletricidade e gás através de plataforma externa",
    "data": "2026-12-28",
    "incidente": "2026-12-07",
    "setor": "Energia",
    "tipo": "Empresa",
    "fornecedor": "Prestador externo sem identificação pública",
    "certeza": "Alcance em análise",
    "risco": "Alto",
    "dados": [
      "Nome",
      "Telefone",
      "Email",
      "NIF"
    ],
    "factos": "A Repsol confirmou à Lusa e ao Observador que, a 7 de dezembro de 2026, um acesso indevido a uma plataforma de um prestador de serviços resultou na extração de dados de clientes e potenciais clientes de eletricidade e gás. A situação foi divulgada a 28 de dezembro, com confirmação pública a 29.",
    "impacto": "Foram afetados nomes, números de telefone, endereços de email e NIF. A empresa não identificou dados bancários entre os elementos comprometidos e não indicou o total de pessoas afetadas. A combinação de contactos e NIF pode facilitar fraude dirigida.",
    "resposta": "A empresa informou que suspendeu preventivamente o serviço afetado, iniciou uma análise com o prestador, notificou a CNPD e o CNCS e comunicou com os titulares afetados.",
    "empresa": "Restringir os acessos do prestador, controlar exportações de dados, rever o tratamento de contactos comerciais e testar a resposta a incidentes com terceiros.",
    "utilizador": "Confirma os pedidos de pagamento por canais oficiais. Não partilhes códigos de verificação, palavras-passe nem dados bancários em resposta a contactos inesperados.",
    "agora": "Se recebeste um aviso, confirma com a Repsol os dados que te dizem respeito. Guarda esse aviso e verifica a origem de pedidos de pagamento ou alterações contratuais.",
    "canal": "https://www.repsol.pt/particulares/contacto/",
    "fontes": [
      "https://observador.pt/2026/12/28/incidente-de-seguranca-tera-exposto-dados-de-clientes-da-repsol/",
      "https://www.rtp.pt/noticias/economia/repsol-confirma-acesso-nao-autorizado-a-dados-pessoais-de-clientes-de-eletricidade-e-gas_n1788394"
    ]
  },
]
