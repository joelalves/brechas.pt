import { normalizar } from './busqueda.ts'

// A classificação só usa os campos publicados. Uma menção na prevenção ou na
// descrição de uma coima nunca é prova da exposição de um tipo de dados.
export const categorias = [
  {
    id: 'utilizador',
    nome: 'Nome de utilizador',
    padrao: /\b(?:nomes? de utilizador(?:es)?|usernames?|identificador(?:es)? de utilizador)\b/,
  },
  {
    id: 'mensagens',
    nome: 'Mensagens privadas',
    padrao:
      /\b(?:mensagens (?:privadas|diretas|entre|trocadas)|mensagem privada|conversas? (?:privadas?|com|entre)|correspondencia eletronica|conteudo (?:de|dos) e-?mails?|historico de (?:chats?|conversas))\b/,
  },
  {
    id: 'economicos',
    nome: 'Dados económicos',
    padrao:
      /\b(?:dados (?:economicos|financeiros|fiscais)|situacao (?:economica|financeira)|rendimentos?|dividas?|saldos? bancarios?|movimentos bancarios|declaracoes? de irs)\b/,
  },
  {
    id: 'denuncias',
    nome: 'Denúncias ou sanções',
    padrao:
      /\b(?:denuncias? ou sancoes|denuncias?|sancoes|sancao disciplinar|contraordenacoes|infracoes de transito)\b/,
  },
  {
    id: 'localizacao',
    nome: 'IP ou localização',
    padrao: /\b(?:enderecos? ip|ip ou localizacao|geolocalizacao|localizacao|coordenadas gps)\b|^ip$/,
  },
  {
    id: 'assinatura',
    nome: 'Assinatura',
    padrao: /\bassinaturas?\b(?! (?:de servico|mensal|anual|da revista|do jornal))/,
  },
] as const

export function categoriaDe(dado: string) {
  const texto = normalizar(dado)
  return categorias.find((c) => c.padrao.test(texto))
}
export function dadosParaFiltro(dados: string[]) {
  return [...new Set(dados.flatMap((d) => [d, categoriaDe(d)?.nome ?? d]))]
}

// Destaca o termo usado pela notícia sem alterar a ficha nem a exportação.
export function dadosEmDestaque(dados: string[], filtro: string | null) {
  if (!filtro) return dados
  const correspondente = dados.find((d) => d === filtro || categoriaDe(d)?.nome === filtro)
  return correspondente ? [correspondente, ...dados.filter((d) => d !== correspondente)] : dados
}

// Só para um excerto de notícia com indicação explícita de exposição.
export function detetarCategorias(texto: string) {
  const trechos = normalizar(texto)
    .split(/[.!?;\n]/)
    .filter(
      (t) =>
        /\b(?:expost[oa]s?|expos|expor|comprometid[oa]s?|divulgad[oa]s?|roubad[oa]s?|incluem|incluia[m]?|incluindo|acesso (?:a|aos|as)|fuga de|afetad[oa]s?|aced(?:eu|eram) a)\b/.test(
          t,
        ) &&
        !/\b(?:nao|sem|exclui\w*|exceto|intact\w*|apenas|recomenda\w*|alerta\w*|evit\w*|avis\w*|aten[cç]ao|aconselha\w*|pendente\w*|para assinatura|possiveis sancoes|sujeit[oa] a|aplicou|podera|pode ser|na duvida)\b/.test(
          t,
        ),
    )
  return categorias
    .filter((c) =>
      trechos.some(
        (t) =>
          c.padrao.test(t) &&
          (c.id !== 'denuncias' ||
            /\b(?:dados (?:de|das|sobre) (?:denuncias|sancoes)|registos? de (?:denuncias|sancoes)|denuncias de transito|contraordenacoes|infracoes de transito|sancoes disciplinares)\b/.test(
              t,
            )),
      ),
    )
    .map((c) => c.nome)
}
