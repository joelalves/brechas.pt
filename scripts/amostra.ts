import type { Ficha } from '../src/data/registro.ts'

// A data refere-se ao aviso ou à fonte citada. Não é necessariamente o dia da intrusão.
export const amostra: Omit<Ficha, 'sancao' | 'marcos' | 'destaques'>[] = [
  {
    entidade: 'Dominios.pt',
    titulo: 'Acesso a dados de clientes e pedidos de suporte',
    data: '2026-12-22',
    setor: 'Tecnologia',
    risco: 'Alto',
    certeza: 'Exposição confirmada',
    dados: ['Email', 'Telefone', 'Morada', 'Nome', 'Pedidos de suporte'],
    factos:
      'A Dominios.pt comunicou que terceiros extraíram dados de clientes. A empresa isolou os sistemas afetados e anunciou a reposição das palavras-passe e o reforço dos controlos de acesso.',
    impacto:
      'A informação pode incluir contactos e documentos enviados em pedidos de suporte desde 21 de outubro. A notícia não discrimina os ficheiros de cada cliente.',
    empresa:
      'Limitar o acesso aos anexos às equipas responsáveis e definir prazos de eliminação.\nExigir autenticação multifator nas operações sobre domínios e alertar para exportações invulgares.',
    utilizador:
      'Evita juntar segredos ou documentos completos aos pedidos de suporte. Oculta os campos de que a equipa não precisa.',
    agora:
      'Entra pelo endereço habitual do fornecedor e segue as instruções de recuperação da conta.\nRevê os pedidos recentes e as definições dos teus domínios. Se partilhaste um segredo num pedido, substitui-o no serviço de origem.',
    fontes: [
      'https://www.rtp.pt/noticias/economia/tecnologica-dominiospt-alvo-de-ciberataque-que-acede-a-dados-pessoais-de-clientes_n1787254',
    ],
    canal: 'https://www.dominios.pt/sobre/contactos/',
  },
  {
    entidade: 'Universidade da Madeira',
    titulo: 'Divulgação de dados da comunidade académica',
    data: '2026-12-16',
    setor: 'Educação',
    risco: 'Alto',
    certeza: 'Exposição confirmada',
    dados: ['Dados por especificar'],
    factos:
      'A universidade comunicou a extração e divulgação externa de informação pessoal. Ativou o plano de resposta e limitou temporariamente o acesso a plataformas académicas e administrativas.',
    impacto:
      'A comunicação citada pela RTP abrange a comunidade académica. Não identifica todos os campos divulgados nem o universo exato de pessoas afetadas.',
    empresa:
      'Inventariar os portais de cada unidade e atribuir responsáveis pelas atualizações.\nSeparar os serviços públicos dos sistemas académicos e limitar as permissões por função.',
    utilizador:
      'Separa a conta académica das contas pessoais. Usa uma palavra-passe exclusiva e ativa a autenticação multifator sempre que possível.',
    agora:
      'Consulta os avisos da universidade através dos canais habituais e segue as instruções para a tua conta.\nSe receberes um pedido inesperado de pagamento de propinas, confirma-o com os serviços académicos.',
    fontes: [
      'https://www.rtp.pt/noticias/pais/divulgacao-de-dados-pessoais-apos-ataque-informatico-a-universidade-da-madeira_n1785830',
    ],
    canal: 'https://uma.pt/sobre/extensao-universitaria/encarregado-de-protecao-de-dados/incidentes',
  },
  {
    entidade: 'EPAL',
    titulo: 'Acesso a dados de clientes e trabalhadores',
    data: '2026-12-10',
    setor: 'Água e ambiente',
    risco: 'Médio',
    certeza: 'Alcance em análise',
    dados: ['Dados por especificar'],
    factos:
      'A EPAL confirmou o acesso a informação pessoal durante um ataque aos sistemas do grupo. Comunicou que o abastecimento e a qualidade da água se mantiveram.',
    impacto:
      'Na data da notícia, a empresa estava a apurar a extensão do acesso. A fonte não especificava os dados consultados em cada contrato.',
    empresa:
      'Distinguir as permissões de acesso à faturação, aos recursos humanos e à operação da rede.\nDetetar exportações atípicas de registos de clientes e ensaiar a resposta com os prestadores de serviços.',
    utilizador:
      'Guarda os contactos oficiais do fornecedor e confirma alterações de faturação na área de cliente.',
    agora:
      'Confere a última fatura no canal habitual antes de pagar uma referência recebida por mensagem.\nContacta a EPAL para esclarecer se o teu contrato foi abrangido.',
    fontes: [
      'https://www.rtp.pt/noticias/pais/ataque-informatico-a-epal-acede-a-dados-de-trabalhadores-e-clientes_n1784596',
      'https://www.rtp.pt/noticias/pais/epal-alvo-de-ciberataque-sem-impacto-no-abastecimento-de-agua_n1784174',
    ],
    canal: 'https://www.epal.pt/EPAL/menu/epal/quem-somos/contactos',
  },
  {
    entidade: 'Worten',
    titulo: 'Contactos e números de contribuinte de clientes expostos',
    data: '2026-11-12',
    setor: 'Retalho',
    risco: 'Alto',
    certeza: 'Exposição confirmada',
    dados: ['NIF', 'Email', 'Telefone', 'Encomendas'],
    factos:
      'A Worten confirmou o acesso indevido a dados de clientes e prestadores de serviços. A empresa comunicou que corrigiu a falha identificada e reforçou o controlo de acessos.',
    impacto:
      'A comunicação aos clientes refere NIF, contactos e, em alguns casos, identificadores de encomendas. Segundo a empresa, o acesso não incluiu dados de pagamento nem credenciais.',
    empresa:
      'Mostrar o NIF completo apenas a quem precisa dele para faturar.\nTestar as permissões de consulta de encomendas após cada atualização e acompanhar acessos em volume.',
    utilizador:
      'Usa a área de cliente para seguir devoluções e pedidos. Conhecer o teu NIF ou o número de uma compra não prova a identidade de quem te contacta.',
    agora:
      'Revê os avisos da Worten. Se alguém prometer um reembolso, confirma o pedido no canal oficial antes de fornecer informação.\nNão comuniques códigos de autenticação.',
    fontes: [
      'https://eco.sapo.pt/2026/11/12/ciberataque-a-worten-acedeu-a-nif-contactos-telefonicos-e-email-de-clientes/',
      'https://www.rtp.pt/noticias/economia/worten-alvo-de-ciberataque-que-acedeu-a-dados-de-clientes-e-prestadores-de-servicos_n1778556',
    ],
    canal: 'https://institucional.worten.pt/politica-privacidade/',
  },
  {
    entidade: 'CTT',
    titulo: 'Contactos de entregas em cacifos Locky acedidos por terceiros',
    data: '2026-04-27',
    setor: 'Logística',
    risco: 'Médio',
    certeza: 'Alcance em análise',
    dados: ['Telefone', 'Email', 'Encomendas'],
    factos:
      'Os CTT reconheceram o acesso a contactos usados para avisos de entrega em cacifos Locky. Comunicaram a notificação do incidente e o contacto com os clientes afetados.',
    impacto:
      'Foram referidos contactos e informação relativa a encomendas. Os CTT afastaram o acesso a moradas completas, palavras-passe e dados financeiros. A dimensão alegada não foi usada como contagem de pessoas.',
    empresa:
      'Apagar os contactos de notificação quando deixam de ser necessários e limitar a informação visível em cada consulta de entrega.\nMonitorizar volumes invulgares de consultas.',
    utilizador:
      'Consulta as entregas na aplicação oficial e guarda os códigos de recolha apenas enquanto forem necessários.',
    agora:
      'Desconfia de mensagens de pagamento urgente para desbloquear uma encomenda.\nConfirma o estado da entrega diretamente nos CTT e comunica qualquer recolha que não reconheças.',
    fontes: ['https://www.rtp.pt/noticias/pais/hacker-tera-roubado-um-milhao-dados-dos-ctt_v1737315'],
    canal: 'https://www.ctt.pt/ajuda/particulares/',
  },
  {
    entidade: 'TAP Air Portugal',
    titulo: 'Dados de passageiros divulgados após ataque de ransomware',
    data: '2022-09-23',
    setor: 'Transportes',
    risco: 'Alto',
    certeza: 'Exposição confirmada',
    dados: ['Nome', 'Email', 'Telefone', 'Morada', 'Data de nascimento'],
    factos:
      'Após o ataque de agosto de 2022, foram publicados dados pessoais associados à TAP. A companhia avisou clientes sobre o risco de utilização indevida. A data da ficha corresponde à inclusão no Have I Been Pwned.',
    impacto:
      'O conjunto incluiu informação de identificação e contactos. Um endereço de email presente na base não permite inferir que todos os campos dessa pessoa ficaram expostos.',
    empresa:
      'Restringir o acesso aos perfis de passageiros e limitar a conservação dos dados de viagem.\nVigiar transferências anómalas e testar o restauro de cópias isoladas.',
    utilizador:
      'Mantém a conta de passageiro protegida com uma palavra-passe exclusiva. Evita publicar fotografias do cartão de embarque.',
    agora:
      'Verifica o email utilizado na reserva no Have I Been Pwned e procura a entrada TAP Air Portugal.\nConsulta a tua conta de passageiro e confirma quaisquer alterações através da companhia.',
    fontes: [
      'https://haveibeenpwned.com/Breach/tapairportugal',
      'https://www.rtp.pt/noticias/economia/tap-alerta-clientes-afetados-para-risco-de-uso-ilegitimo-de-dados_n1432791',
    ],
    canal: 'https://www.flytap.com/',
  },
]
