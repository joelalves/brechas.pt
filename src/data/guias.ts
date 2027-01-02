import { categorias } from './categorias.ts'
import { normalizar } from './busqueda.ts'
const phishing = 'https://www.cncs.gov.pt/pt/boas-praticas-contra-o-phishing-o-smishing-e-o-vishing/'
const banco =
  'https://clientebancario.bportugal.pt/pt-pt/noticias/esteja-atento-fraude-online-e-aja-rapidamente'
const acesso = 'https://www.cnpd.pt/cidadaos/direitos/direito-de-acesso-aos-dados/'
const conselhos: Record<(typeof categorias)[number]['id'], [string, string, string]> = {
  utilizador: [
    'Um nome de utilizador pode ligar perfis teus em serviços diferentes.',
    'Revê em que serviços usas o mesmo identificador e que informação está visível.',
    'Ativa a autenticação de dois fatores e revê os acessos recentes à conta.',
  ],
  mensagens: [
    'Uma conversa privada pode revelar informação sobre ti e sobre os teus contactos.',
    'Confirma com a entidade quais as conversas e anexos abrangidos.',
    'Se uma conversa continha códigos ou palavras-passe ainda válidos, substitui-os.',
  ],
  economicos: [
    'Quem conhece detalhes sobre os teus rendimentos pode usá-los num pedido de pagamento falso.',
    'Consulta movimentos e avisos na aplicação oficial do banco.',
    'Confirma qualquer alteração de IBAN com a entidade através de um contacto já conhecido.',
  ],
  denuncias: [
    'Um processo pode identificar quem apresentou uma denúncia e outras pessoas envolvidas.',
    'Pede à entidade que identifique os dados partilhados e os destinatários.',
    'Conserva as respostas e evita reenviar documentos do processo por canais informais.',
  ],
  localizacao: [
    'Um histórico de localizações pode revelar rotinas. Um endereço IP isolado não identifica uma morada exata.',
    'Confirma se estão em causa endereços de rede, coordenadas ou trajetos guardados.',
    'Revê as aplicações que têm acesso contínuo à tua localização.',
  ],
  assinatura: [
    'A imagem de uma assinatura pode ser reutilizada num documento sem autorização.',
    'Confirma com a entidade quais os documentos abrangidos.',
    'Se desconheces um contrato, pede uma cópia e guarda prova da tua comunicação.',
  ],
}
export const guias = [
  ...categorias.map(({ id, nome, padrao }) => {
    const [risco, ...passos] = conselhos[id]
    return { id, nome, padrao, risco, passos, fonte: acesso, origem: 'CNPD · Pedir acesso aos dados' }
  }),
  {
    id: 'contactos',
    nome: 'Email, telefone e morada',
    padrao: /email|e-mail|telefone|telemovel|morada|contacto|endereco|nome|correio/,
    risco: 'Uma mensagem pode usar o teu nome e morada para parecer uma comunicação legítima.',
    passos: [
      'Abre a aplicação ou escreve o endereço oficial. Evita seguir ligações recebidas por SMS.',
      'Desliga chamadas que peçam códigos e volta a ligar para o contacto oficial da organização.',
      'Se receberes avisos de acesso desconhecidos, revê as sessões e os métodos de recuperação da conta.',
    ],
    fonte: phishing,
    origem: 'CNCS · Mensagens e chamadas fraudulentas',
  },
  {
    id: 'documentos',
    nome: 'NIF e documentos de identificação',
    padrao: /nif|contribuinte|civil|identifica|nascimento|passaporte|certid|matricula/,
    risco: 'Com vários identificadores, alguém pode tentar apresentar-se em teu nome.',
    passos: [
      'Pergunta à entidade quais os campos expostos e se foram divulgadas cópias de documentos.',
      'Guarda os avisos e as referências de contratos ou pedidos que não reconheças.',
      'Confirma esses pedidos diretamente com o prestador. Se suspeitares de fraude, contacta as autoridades.',
    ],
    fonte: acesso,
    origem: 'CNPD · Direito de acesso',
  },
  {
    id: 'palavras-passe',
    nome: 'Palavras-passe e acessos',
    padrao: /passe|password|senha|credencia|token/,
    risco: 'Uma palavra-passe reutilizada pode dar acesso a vários serviços.',
    passos: [
      'Muda a palavra-passe no serviço afetado e onde a tenhas repetido. Dá prioridade ao email.',
      'Termina sessões desconhecidas e revê os contactos de recuperação.',
      'Usa uma palavra-passe única em cada serviço e ativa a autenticação multifator.',
    ],
    fonte: 'https://www.cncs.gov.pt/pt/boas-praticas-passwords/',
    origem: 'CNCS · Palavras-passe',
  },
  {
    id: 'cartoes',
    nome: 'Cartões de pagamento',
    padrao: /cartao|cartoes|pagamento|credito|debito/,
    risco:
      'Dados de pagamento podem ser usados em tentativas de compra e chamadas de falsos funcionários do banco.',
    passos: [
      'Contacta o banco pelo número oficial e pede orientação para bloquear ou substituir o cartão.',
      'Confere movimentos e comunica imediatamente operações que não reconheças.',
      'Nunca partilhes códigos nem aproves operações pedidas por telefone.',
    ],
    fonte: banco,
    origem: 'Banco de Portugal · Fraude online',
  },
  {
    id: 'iban',
    nome: 'IBAN e dados bancários',
    padrao: /iban|bancar|financeir|conta bancaria/,
    risco: 'Os dados da conta podem tornar mais convincentes os pedidos de pagamento fraudulentos.',
    passos: [
      'Ativa alertas e acompanha os movimentos da conta, incluindo débitos diretos.',
      'Confirma pedidos de alteração de IBAN por um contacto que já conheces.',
      'Se encontrares um movimento suspeito, contacta de imediato o banco pelos canais oficiais.',
    ],
    fonte: banco,
    origem: 'Banco de Portugal · Fraude online',
  },
  {
    id: 'saude',
    nome: 'Informação de saúde',
    padrao: /saude|clinic|medic|diagnost|tratamento|pedidos? de comparticipacao/,
    risco: 'Informação clínica pode revelar detalhes privados e ser usada em tentativas de pressão.',
    passos: [
      'Contacta a unidade de saúde ou o encarregado de proteção de dados por um canal seguro.',
      'Pergunta que informação foi afetada, a quem foi transmitida e como estão a limitar o impacto.',
      'Não juntes relatórios clínicos a denúncias públicas. Guarda os comprovativos em privado.',
    ],
    fonte: acesso,
    origem: 'CNPD · Direito de acesso',
  },
  {
    id: 'encomendas',
    nome: 'Encomendas e pedidos de suporte',
    padrao: /encomenda|compra|suporte|pedido|transac|entrega/,
    risco: 'Uma referência verdadeira pode ser usada num pedido falso de pagamento ou assistência.',
    passos: [
      'Confirma o estado da entrega diretamente na aplicação da loja ou da transportadora.',
      'Evita instalar programas de suporte a pedido de alguém que te contactou.',
      'Comunica ao comerciante pedidos de taxas ou reembolsos inesperados.',
    ],
    fonte: phishing,
    origem: 'CNCS · Phishing, smishing e vishing',
  },
]
export const guiaDe = (s: string) => guias.find((g) => g.padrao.test(normalizar(s)))
export const direitos = [
  {
    id: 'acesso',
    nome: 'Pedir acesso aos dados',
    fonte: acesso,
    texto:
      'Solicito confirmação de que tratam dados pessoais que me dizem respeito. Em caso afirmativo, peço uma cópia desses dados e informação sobre as finalidades, categorias, origem, destinatários e prazos de conservação. Agradeço que indiquem, se possível, se os meus dados estiveram envolvidos no incidente divulgado e quais as medidas de proteção recomendadas.',
  },
  {
    id: 'apagamento',
    nome: 'Pedir o apagamento',
    fonte: 'https://www.cnpd.pt/cidadaos/direitos/direito-ao-apagamento-dos-dados/',
    texto:
      'Solicito o apagamento dos dados pessoais relativos a [identificar o serviço e os dados], com o seguinte fundamento [explicar o motivo aplicável]. Agradeço confirmação do tratamento do meu pedido. Se for necessário conservar algum dado, peço que indiquem quais, o fundamento e o prazo de conservação.',
  },
]
