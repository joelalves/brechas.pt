import type { Sancao } from '../data/sancoes.ts'
import type { Ficha } from '../data/registro.ts'

// Apenas ligações editoriais a uma ficha estável. O nome da entidade, por si só, não identifica o caso.
const lisboa = 'CNPD 2021/1569'
const decisoes = new Map<string, Sancao>([
  [
    'municipio-de-lisboa-2021-07-01',
    {
      estado: 'aplicada',
      ambito: 'PT',
      processo: lisboa,
      autoridade: 'Tribunal Central Administrativo Sul',
      data: '2026-09-10',
      valor: '463700',
      fonte: 'https://eco.sapo.pt/2026/09/10/russiagate-camara-de-lisboa-condenada-a-pagar-463-mil-euros/',
      acompanhamento:
        'https://observador.pt/2026/09/10/camara-municipal-de-lisboa-condenada-a-pagar-4637-mil-euros-na-sequencia-do-caso-russiagate/',
      nota: 'O tribunal reduziu a coima pela partilha de dados de promotores de manifestações após a prescrição de mais 42 contraordenações. O valor diz respeito ao conjunto do processo.',
    },
  ],
  [
    'municipio-de-setubal-2022-11-16',
    {
      estado: 'impugnada',
      ambito: 'PT',
      processo: 'CNPD 2022/1040',
      autoridade: 'Comissão Nacional de Proteção de Dados',
      data: '2022-11-16',
      valor: '170000',
      fonte: 'https://www.cnpd.pt/comunicacao-publica/noticias/cnpd-aplica-primeira-sancao-por-falta-de-epd/',
      acompanhamento:
        'https://www.mun-setubal.pt/wp-content/uploads/2026/02/Orcamento-e-Grandes-Opcoes-do-Plano-2026VF.pdf#page=208',
      nota: 'A coima única abrange falhas de integridade e confidencialidade dos dados de refugiados e a falta de encarregado de proteção de dados. O orçamento municipal de 2026 identifica a impugnação no Tribunal Administrativo e Fiscal de Almada (27/23.4BEALM).',
    },
  ],
  [
    'facebook-2021-04-05',
    {
      estado: 'impugnada',
      ambito: 'externo',
      processo: 'DPC IN-21-4-2',
      autoridade: 'Data Protection Commission (Irlanda)',
      data: '2022-11-28',
      valor: '265000000',
      fonte:
        'https://dataprotection.ie/en/news-media/press-releases/data-protection-commission-announces-decision-in-facebook-data-scraping-inquiry',
      acompanhamento: 'https://www.dataprotection.ie/en/dpc-guidance/decisions/fines',
      nota: 'A autoridade irlandesa sancionou a Meta Platforms Ireland por falhas de proteção de dados desde a conceção e por defeito, na sequência da divulgação de dados do Facebook em abril de 2021. O valor abrange todo o processo internacional. A DPC assinala recurso pendente.',
    },
  ],
])

// As fichas anteriores à introdução do campo sancao também contam para a deduplicação.
export const idsComDecisao = Object.freeze([...decisoes.keys()])

// Mantém as versões já guardadas na base e respeita a remoção explícita no backoffice (null).
export function comDecisao(id: string, f: Ficha): Ficha {
  const s = decisoes.get(id)
  return s && f.sancao === undefined ? { ...f, sancao: { ...s } } : f
}

const historicoLisboa = [
  [
    '2022-01-14',
    'A CNPD anunciou uma coima única de 1 250 000 €.',
    'https://www.cnpd.pt/comunicacao-publica/noticias/cnpd-aplica-sancao-ao-municipio-de-lisboa/',
  ],
  [
    '2024-08-13',
    'A CNPD comunicou a redução judicial para 1 027 500 €.',
    'https://www.cnpd.pt/comunicacao-publica/noticias/tribunal-confirma-violacao-do-rgpd-pela-autarquia-de-lisboa/',
  ],
  [
    '2025-08-06',
    'O ECO noticiou uma nova redução para cerca de 738 mil euros.',
    'https://eco.sapo.pt/2025/08/06/russiagate-camara-de-lisboa-perde-recurso-e-arrisca-pagar-738-mil-euros/',
  ],
  [
    '2026-01-27',
    'A CNPD comunicou que o Tribunal Constitucional indeferiu a reclamação do município no Acórdão n.º 22/2026.',
    'https://www.cnpd.pt/comunicacao-publica/noticias/tribunal-constitucional-decide-indeferir-reclamacao-do-municipio-de-lisboa/',
  ],
]
// A pena individual não integra o total das coimas administrativas da organização.
const avisoFeira =
  'https://pgreg-porto.ministeriopublico.pt/destaque/corrupcao-violacao-do-dever-de-sigilo-condenacao-em-1-instancia-ministerio-publico-na'
export function multaPenal(f: Ficha) {
  if (!f.fontes.includes(avisoFeira)) return
  return {
    fonte:
      'https://pgreg-porto.ministeriopublico.pt/destaque/corrupcao-violacao-do-dever-de-sigilo-condenacao-em-1a-instancia-ministerio-publico-na',
    nota: 'O tribunal condenou duas pessoas em primeira instância em 100 dias de multa por violação do dever de sigilo. O comunicado do Ministério Público não indica o montante em euros. Na data do comunicado, a sentença ainda admitia recurso. Estas penas individuais ficam fora do total de coimas das entidades.',
  }
}

export const antecedentes = (s: Sancao) =>
  s.ambito === 'PT' && s.processo === lisboa ? historicoLisboa.filter(([data]) => data < s.data) : []
