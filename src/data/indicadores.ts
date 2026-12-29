import { certezas, contexto, dominio, hoje, unica, type Publicacao } from './registro.ts'
export const cnpd = {
  titulo: 'Violações de dados pessoais',
  unidade: 'Processos instaurados pela CNPD',
  inicio: 2020,
  valores: [301, 318, 367, 409, 332, 472],
  fontes: [
    [
      'Relatório da CNPD de 2024, p. 20',
      'https://www.cnpd.pt/media/l2vkfwc4/cndp_relatorioatividades_2024.pdf#page=20',
    ],
    [
      'Relatório da CNPD de 2025, p. 35',
      'https://www.cnpd.pt/media/v50frkwy/relatorio-atividades-de-2025.pdf#page=35',
    ],
  ],
}
export const cert = {
  titulo: 'Incidentes de cibersegurança',
  unidade: 'Registos do CERT.PT sem fontes automáticas',
  inicio: 2016,
  valores: [413, 501, 599, 754, 1418, 1781, 2023, 2025, 2758],
  fontes: [
    [
      'CNCS · Riscos & Conflitos 2025, p. 24',
      'https://cncs.gov.pt/docs/rel-riscosconflitos2025-obcibercncs.pdf#page=24',
    ],
  ],
}
export const cve = {
  titulo: 'Vulnerabilidades publicadas',
  unidade: 'Registos CVE em todo o mundo',
  inicio: 2019,
  valores: [17305, 18322, 20149, 25073, 28816, 39953, 48149],
  fontes: [
    [
      'Série mensal do brechas.es',
      'https://github.com/midudev/brechas.es/blob/28bdba66c4296680be2cfda2cfb5099d4ebe8228/src/data/cve.json',
    ],
  ],
}
export const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
export const anos = (lista: Publicacao[]) =>
  unica([hoje().slice(0, 4), ...lista.map((f) => f.data.slice(0, 4))]).reverse()
// O estado editorial é independente da confirmação do incidente pelas fontes.
// A distribuição de ocorrências usa apenas datas exatas, sem imputar a divulgação.
export function serieAnual(lista: Publicacao[], fim = Number(hoje().slice(0, 4))) {
  const porAno = Map.groupBy(lista, (f) => Number(f.data.slice(0, 4)))
  const ocorrencias = Map.groupBy(lista, (f) => contexto(f).incidente.slice(0, 4))
  return Array.from({ length: fim - 2019 }, (_, i) => {
    const ano = i + 2020
    const casos = porAno.get(ano) ?? []
    const [confirmadas, em_analise, por_confirmar] = certezas.map(
      (c) => casos.filter((f) => f.certeza === c).length,
    )
    const fontes = casos.flatMap((f) => f.fontes)
    return {
      ano,
      divulgacoes: casos.length,
      confirmadas,
      em_analise,
      por_confirmar,
      fichas_por_validar: casos.filter((f) => f.automatica).length,
      entidades: new Set(casos.map((f) => f.entidade)).size,
      referencias: new Set(fontes.map((f) => f.split('#')[0])).size,
      dominios: new Set(fontes.map(dominio)).size,
      divulgacoes_sem_data_de_incidente: casos.filter((f) => !contexto(f).incidente).length,
      incidentes_por_ano_de_ocorrencia: ocorrencias.get(String(ano))?.length ?? 0,
    }
  })
}
export const contar = (vs: string[]) =>
  [...Map.groupBy(vs, (x) => x)]
    .map(([nome, arr]) => ({ nome, n: arr.length }))
    .sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'pt-PT'))
export const numero = (n: number) => n.toLocaleString('pt-PT')
export const menu = [
  ['/brechas', 'Brechas'],
  ['/empresas', 'Empresas'],
  ['/instituicoes', 'Instituições'],
  ['/minhas-empresas', 'As minhas empresas'],
  ['/estatisticas', 'Estatísticas e mapa'],
  ['/relatorio/' + hoje().slice(0, 4), 'Relatório anual'],
  ['/prazos', 'Tempo até à divulgação'],
  ['/fornecedores', 'Fornecedores'],
  ['/certificacoes', 'Certificações'],
  ['/sancoes', 'Coimas e decisões'],
  ['/cve', 'Vulnerabilidades'],
  ['/guias', 'Guias de proteção'],
  ['/verificar', 'Verificar exposição'],
  ['/avisar', 'Comunicar uma brecha'],
  ['/conectar', 'RSS, dados e MCP'],
  ['/manifesto', 'Manifesto'],
  ['/fontes', 'Fontes'],
  ['/criterios', 'Critérios'],
  ['/aviso-legal', 'Aviso legal'],
]
