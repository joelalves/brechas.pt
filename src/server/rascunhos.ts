import { isDeepStrictEqual } from 'node:util'
import { ErroEditorial, validar, type Ficha } from '../data/registro.ts'
import { normalizar } from '../data/busqueda.ts'
import { marcaEntidade } from '../data/logotipos.ts'
import { orientacao } from './fontes.ts'
import { suficiente } from './provas.ts'
import type { Base } from './db.ts'
import { condicaoPrivada, lacunas, type Pesquisa, type Referencia } from './pesquisa-rascunhos.ts'

const campos = {
  logotipo: 'logótipo',
  setor: 'setor',
  data: 'divulgação',
  incidente: 'início do incidente',
  detecao: 'deteção',
  risco: 'risco',
  certeza: 'grau de confirmação',
  emInvestigacao: 'investigação editorial',
  dados: 'tipos de dados',
  factos: 'factos',
  impacto: 'impacto',
  empresa: 'prevenção na organização',
  utilizador: 'prevenção para utilizadores',
  agora: 'ações imediatas',
  fontes: 'fontes',
} as const
type Campo = keyof typeof campos
type Estudo = {
  quando: string
  versao: number
  alterados: string[]
  falta: string
  risco: string
  avaliacao: string
  fontes: string[]
  editorial?: string
  natureza?: Referencia['nivel']
  conflito: boolean
  ultimaAlteracao?: string[]
  lacunas: string[]
}
export type BalancoRascunhos = {
  analisados: number
  alterados: number
  completos: number
  conflitos: number
  canais: number
  falhas: number
}
function existe(db: Base, t: string) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t)
}
export function estudos(db: Base, ids: string[]) {
  const mapa = new Map<string, Estudo>()
  if (!ids.length || !existe(db, 'estudos_rascunhos')) return mapa
  for (const r of db
    .prepare('SELECT ficha,estudo FROM estudos_rascunhos WHERE ficha IN (SELECT value FROM json_each(?))')
    .all(JSON.stringify(ids)))
    mapa.set(String(r.ficha), JSON.parse(String(r.estudo)))
  return mapa
}
export function ultimoEstudo(db: Base) {
  if (!existe(db, 'rondas_rascunhos')) return
  const r = db.prepare('SELECT dados FROM rondas_rascunhos ORDER BY seq DESC LIMIT 1').get()
  if (r)
    return JSON.parse(String(r.dados)) as BalancoRascunhos & {
      quando: string
      manual: boolean
      falharam: string[]
    }
}

// Guardar também os campos apagados deliberadamente. Uma mudança de entidade
// invalida o parecer anterior e impede que uma referência antiga seja herdada.
export function protegerEdicao(db: Base, id: string, antes: Ficha, depois: Ficha) {
  const chaves = (Object.keys(campos) as Campo[]).filter(
    (k) => !isDeepStrictEqual(antes[k] ?? '', depois[k] ?? ''),
  )
  const mudou = antes.entidade !== depois.entidade
  if (!mudou && !chaves.length) return
  db.exec(
    'CREATE TABLE IF NOT EXISTS edicao_rascunhos(ficha TEXT PRIMARY KEY REFERENCES fichas(id) ON DELETE CASCADE,campos TEXT NOT NULL) STRICT',
  )
  const atual = db.prepare('SELECT campos FROM edicao_rascunhos WHERE ficha=?').get(id)
  const bloqueados = new Set<string>(atual ? JSON.parse(String(atual.campos)) : [])
  for (const k of chaves) bloqueados.add(k)
  if (mudou || chaves.includes('fontes')) {
    if (existe(db, 'estudos_rascunhos')) db.prepare('DELETE FROM estudos_rascunhos WHERE ficha=?').run(id)
  }
  db.prepare('INSERT OR REPLACE INTO edicao_rascunhos VALUES(?,?)').run(id, JSON.stringify([...bloqueados]))
}

function recomendacoes(dados: string[], setor: string, contexto: string) {
  const t = normalizar([...dados, setor, contexto].join(' '))
  const simples = dados.map((d) => d.replace(/ \((?:possível|potencial|parcial)\)$/i, ''))
  const base = orientacao(simples, /\b(?:fornecedor|prestador|subcontratante)\b/.test(t), setor)
  if (simples.some((d) => /^Credenciais administrativas$/i.test(d))) base.risco = 'Muito alto'
  const regras: [RegExp, string, string, string, string][] = [
    [
      /saude|comparticipac|clinico/,
      'Um pedido falso de reembolso pode levar à partilha de documentos clínicos ou bancários.',
      'Auditar o acesso aos pedidos de comparticipação e limitar a consulta de anexos às equipas autorizadas.',
      'Trata dos reembolsos na área de cliente da seguradora. Evita enviar documentos clínicos por canais informais.',
      'Se receberes um pedido de pagamento ou de dados clínicos, confirma-o com a seguradora ou o hospital pelo contacto habitual.',
    ],
    [
      /reservas|transferes|agencia de viagens/,
      'Uma referência de reserva pode tornar convincente um pedido fraudulento de pagamento ou de alteração da viagem.',
      'Limitar os dados de cada reserva enviados a prestadores e rever os acessos às reservas anteriores.',
      'Confirma alterações de horários e pagamentos diretamente com a agência antes de usar um link recebido.',
      'Compara a mensagem com o comprovativo da viagem e contacta a agência pelo número da reserva original.',
    ],
    [
      /salariais|salarios|recrutamento|candidaturas|recibos de vencimento/,
      'A informação profissional e financeira pode facilitar pedidos falsos de alteração de conta para pagamento de salários.',
      'Separar os acessos a candidaturas e salários e exigir dupla verificação de alterações bancárias.',
      'Confirma pedidos de documentos ou de alteração do IBAN por um contacto conhecido dos recursos humanos.',
      'Revê as alterações recentes aos teus dados de pagamento. Se houver anomalias, contacta os recursos humanos e o banco.',
    ],
    [
      /encomendas|restauracao|retalho/,
      'O risco mais plausível é uma mensagem sobre uma entrega ou um reembolso que peça um novo pagamento.',
      'Restringir a consulta do histórico de compras e rever os dados enviados a parceiros após cada encomenda.',
      'Usa a aplicação ou o site habitual para acompanhar a encomenda. Desconfia de taxas inesperadas por mensagem.',
      'Confirma a encomenda na tua conta e contacta o apoio ao cliente por um canal que já conheças antes de pagar.',
    ],
    [
      /contabilistic|faturacao|faturas/,
      'As referências comerciais podem dar credibilidade a faturas falsas e pedidos de alteração de IBAN.',
      'Restringir as exportações contabilísticas e exigir dupla validação de alterações aos dados de fornecedores.',
      'Confirma alterações de conta bancária por telefone usando um número já conhecido.',
      'Se receberes uma fatura alterada, suspende o pagamento até confirmares os dados com o fornecedor.',
    ],
    [
      /organismos publicos|administracao publica|alojamento/,
      'Se tiverem sido obtidos dados de contas, podem ocorrer tentativas de acesso indevido ou de imitação de serviços públicos.',
      'Rever contas privilegiadas, invalidar segredos potencialmente expostos e verificar o acesso às cópias de segurança.',
      'Abre os serviços públicos pelos endereços oficiais e ativa autenticação multifator quando disponível.',
      'Se receberes um aviso, confirma a entidade emissora e verifica a atividade da tua conta no portal habitual.',
    ],
    [
      /documento de identifica|passaporte|seguros/,
      'O uso de identificadores em contactos fraudulentos pode facilitar a usurpação de identidade.',
      'Restringir a exportação de relatórios de clientes e ocultar identificadores desnecessários.',
      'Confirma a origem de pedidos de documentos usando o contacto habitual da entidade.',
      'Se receberes um aviso, confirma os documentos abrangidos e guarda qualquer mensagem suspeita sem responder.',
    ],
  ]
  const r = regras.find(([padrao]) => padrao.test(t))
  if (!r)
    return {
      ...base,
      impacto:
        'O alcance individual permanece em análise. Os dados referidos podem facilitar contactos fraudulentos.',
    }
  return { ...base, impacto: r[1], empresa: r[2], utilizador: r[3], agora: r[4] }
}
// Só reconhecer categorias expressamente descritas. Nunca usar os conselhos,
// os dados mencionados em negativos nem uma hipótese como facto confirmado.
function tiposDescritos(texto: string, nivel?: Referencia['nivel']) {
  const tipos: [RegExp, string][] = [
    [/\bnomes?\b(?! de utilizador)/, 'Nome'],
    [/\b(?:email|emails|e-mail|correio eletronico)\b/, 'Email'],
    [/\bcontactos\b/, 'Contactos'],
    [/\b(?:documento de identificacao|passaporte)\b/, 'Documento de identificação'],
    [
      /\b(?:referencias?|datas?) (?:e datas? )?(?:de |das? )?encomendas?\b/,
      'Referências e datas de encomendas',
    ],
    [/\b(?:artigos comprados|produtos comprados)\b/, 'Artigos comprados'],
    [/\bitinerarios?\b/, 'Itinerários'],
    [/\breferencias? de voos?\b/, 'Referências de voos'],
    [/\bdatas? de (?:viagem|reservas?)\b/, 'Datas de viagem'],
    [/\bregistos de utilizadores\b/, 'Registos de utilizadores'],
    [/\bregistos (?:de |relacionados com )encomendas\b/, 'Registos de encomendas'],
    [/\bpedidos de comparticipacao\b/, 'Pedidos de comparticipação'],
    [/\bdespesas de saude\b/, 'Despesas de saúde'],
    [/\bficheiros contabilisticos\b/, 'Ficheiros contabilísticos'],
    [/\bregistos de clientes\b/, 'Registos de clientes'],
    [/\bregistos de fornecedores\b/, 'Registos de fornecedores'],
    [/\bregistos de trabalhadores\b/, 'Registos de trabalhadores'],
  ]
  const classes = new Set<string>()
  for (const frase of normalizar(texto).split(/[.!?;\n]/)) {
    if (
      !/\b(?:contem|envolve|envolvem|inclui|incluem|incluiriam|incluira|incluindo|abrange|abrangem|acesso a|exposicao de|decifrados|em causa|menciona|refere|indica)\b/.test(
        frase,
      )
    )
      continue
    if (
      /\b(?:nao|sem|exclui\w*|exceto|ignora\w*|desconhec\w*|duvida|desment\w*|por apurar|se houve|se inclui\w*|recomenda\w*|evit\w*|prevencao)\b/.test(
        frase,
      )
    )
      continue
    const alegada = nivel === 'alegacao' || /\b(?:alega\w*|supost\w*|incluiriam|conteria\w*)\b/.test(frase)
    const possivel = /\b(?:pode\w*|possive\w*|eventua\w*|potencia\w*)\b/.test(frase)
    for (const [padrao, nome] of tipos)
      if (padrao.test(frase)) classes.add(nome + (alegada ? ' (alegação)' : possivel ? ' (possível)' : ''))
  }
  return [...classes]
}
function setorPeloTexto(f: Ficha, complemento = '') {
  const t = normalizar(f.entidade + ' ' + f.factos + ' ' + complemento)
  return (
    [
      [/hospital|seguros de saude|clinica /, 'Saúde'],
      [/seguradora|seguros de viagem/, 'Seguros'],
      [/agencia de viagens|servicos turisticos/, 'Turismo'],
      [/restauracao|restaurante/, 'Restauração'],
      [/retalhista|loja de bricolage/, 'Retalho'],
      [/industria do mobiliario|fabrico de mobiliario/, 'Indústria do mobiliário'],
      [/tecnologia textil|tecnologia para a industria textil/, 'Tecnologia têxtil'],
      [/municipio|camara municipal|organismos publicos/, 'Administração pública'],
      [/universidade|escola superior/, 'Educação'],
    ] as const
  ).find(([padrao]) => padrao.test(t))?.[1]
}

function preparar(
  antes: Ficha,
  p: Pesquisa,
  nota: Referencia | undefined,
  anterior: Estudo | undefined,
  automatico: boolean,
  travados: Set<string>,
) {
  const f = { ...antes }
  const alterados: string[] = []
  function completar<K extends Campo>(k: K, valor: Ficha[K] | undefined, substituir = false) {
    if (travados.has(k) || !valor || isDeepStrictEqual(f[k], valor)) return
    const atual = f[k]
    if (!substituir && (Array.isArray(atual) ? atual.length : atual)) return
    f[k] = valor
    alterados.push(campos[k])
  }
  const conflito = !!p.ressalvas.length
  const provas = conflito ? [] : p.provas
  const nivel = nota?.nivel ?? anterior?.natureza
  const adicionais = provas.map((v) => v.url)
  if (nota?.adicional && !conflito) adicionais.push(nota.adicional)
  const fontes = travados.has('fontes') ? f.fontes : [...new Set([...f.fontes, ...adicionais])].slice(0, 8)
  const validas = provas.filter((v) => fontes.includes(v.url))
  const forte = suficiente(validas)
  const oficial = validas.some((v) => v.oficial)
  const setores = [...new Set(validas.map((v) => v.setor).filter((v) => v && v !== 'Outros'))]
  const datas = [...new Set(validas.flatMap((v) => v.detecao ?? []))]
  const documentadas = validas.flatMap((v) => v.dados).filter((d) => d !== 'Dados por especificar')
  const contexto = nota?.dados.length
    ? nota.dados
    : nota || (!f.dados.length && f.emInvestigacao && f.fontes.length)
      ? tiposDescritos(nota?.facto ?? f.factos, nivel)
      : []
  const novos = conflito ? [] : [...new Set([...documentadas, ...contexto])]
  const alegada = nivel === 'alegacao' && !forte
  const anteriores = f.dados.filter((d) => d !== 'Dados por especificar')
  const categorias = [...new Set([...anteriores, ...novos])].slice(0, 20)
  completar('logotipo', marcaEntidade(f.entidade))
  completar('fontes', fontes, true)
  completar(
    'setor',
    nota?.setor || (setores.length === 1 ? setores[0] : setorPeloTexto(f, nota?.facto)),
    automatico && f.setor === 'Por determinar',
  )
  if (!conflito) {
    completar('data', nota?.data ?? validas[0]?.data, automatico && !!nota?.data)
    completar('incidente', nota?.incidente)
    completar('detecao', nota?.detecao ?? (datas.length === 1 ? datas[0] : undefined))
  }
  if (categorias.length) completar('dados', categorias, automatico || !anteriores.length)
  const referencia =
    nota?.facto ??
    (validas.length
      ? 'Uma fonte ' +
        (oficial ? 'oficial' : 'jornalística') +
        ' descreve uma possível exposição de dados relacionada com ' +
        f.entidade +
        '.'
      : '')
  if (referencia && !conflito && !f.destaques?.length) {
    const acrescentar = automatico && f.factos && !f.factos.includes(referencia) && nota
    completar(
      'factos',
      acrescentar && f.factos.length + referencia.length < 3998 ? f.factos + '\n\n' + referencia : referencia,
      !!acrescentar && f.factos.length + referencia.length < 3998,
    )
  }
  // Uma confirmação do incidente não comprova a divulgação de dados pessoais.
  // O editor mantém o controlo da marca que exclui a ficha das estatísticas.
  const avaliacao = conflito
    ? 'Há uma ressalva ou um desmentido a verificar.'
    : forte
      ? 'As fontes cruzadas permitem rever o grau de confirmação.'
      : nivel === 'documento'
        ? 'Incidente documentado. Alcance em análise.'
        : nivel === 'relato'
          ? 'Aviso a clientes descrito na imprensa. A exposição individual continua por confirmar.'
          : nivel === 'alegacao'
            ? 'Alegação pública sem confirmação independente.'
            : (anterior?.avaliacao ?? 'Aguardar evidência independente sobre a exposição.')
  completar(
    'certeza',
    f.emInvestigacao || !forte
      ? 'Exposição por confirmar'
      : oficial
        ? 'Exposição confirmada'
        : 'Alcance em análise',
  )
  let risco = anterior?.risco ?? 'Informação insuficiente para estimar o risco.'
  if ((f.factos || validas.length) && f.fontes.length) {
    const conselho = recomendacoes(f.dados, f.setor, f.factos)
    const incerto =
      conflito || alegada || !f.dados.length || f.dados.every((d) => /alegaç|por especificar/i.test(d))
    const estimativa = incerto ? 'Por avaliar' : conselho.risco
    completar('risco', estimativa, automatico && f.risco === 'Por avaliar')
    if (!anterior || nota || forte || conflito)
      risco = incerto
        ? 'Risco por avaliar. A autenticidade ou as categorias de dados estão por esclarecer.'
        : 'Estimativa condicional com base nos tipos de dados descritos na fonte.'
    const impacto = (incerto ? 'O impacto individual ainda é desconhecido. ' : '') + conselho.impacto
    if (!f.destaques?.length && !conflito) completar('impacto', impacto, automatico && !!nota)
    completar('empresa', conselho.empresa)
    completar('utilizador', conselho.utilizador)
    completar('agora', conselho.agora)
  }
  const falta = conflito
    ? 'Confrontar as versões divergentes antes de alterar o grau de confirmação.'
    : (nota?.falta ??
      anterior?.falta ??
      'Confirmar o âmbito em Portugal, os dados abrangidos e as datas com a entidade responsável.')
  const refs = [
    ...new Set([
      ...(nota ? [nota.fonte] : []),
      ...p.ressalvas,
      ...adicionais,
      ...p.relacionadas,
      ...(anterior?.fontes ?? []),
    ]),
  ].slice(0, 10)
  const estudo: Estudo = {
    quando: new Date().toISOString(),
    versao: p.alvo.versao,
    alterados,
    falta,
    avaliacao,
    risco,
    conflito,
    editorial: nota?.fonte ?? anterior?.editorial,
    natureza: nivel,
    fontes: refs,
    lacunas: lacunas(f),
    ultimaAlteracao: alterados.length ? alterados : anterior?.ultimaAlteracao,
  }
  return { f, estudo }
}

// O plano foi preparado antes da leitura da rede. Verificar de novo a versão
// dentro da transação, incluindo quando o Blob obriga a repetir a integração.
export function aplicarRascunhos(
  db: Base,
  pesquisas: Pesquisa[],
  resultados: { id?: string; falhou: boolean }[],
  notas = new Map<string, Referencia>(),
  manual = false,
) {
  if (!db.isTransaction) throw Error('Falta a transação editorial.')
  const falharam = resultados.filter((f) => f.falhou).map((f) => f.id ?? 'outra')
  const rel: BalancoRascunhos = {
    analisados: 0,
    alterados: 0,
    completos: 0,
    conflitos: 0,
    canais: resultados.length,
    falhas: falharam.length,
  }
  if (!pesquisas.length) return rel
  db.exec(`CREATE TABLE IF NOT EXISTS estudos_rascunhos(ficha TEXT PRIMARY KEY REFERENCES fichas(id) ON DELETE CASCADE,estudo TEXT NOT NULL CHECK(json_valid(estudo))) STRICT;
    CREATE TABLE IF NOT EXISTS anteriores_rascunhos(ficha TEXT NOT NULL REFERENCES fichas(id) ON DELETE CASCADE,versao INTEGER NOT NULL,trabalho TEXT NOT NULL, PRIMARY KEY(ficha,versao)) STRICT;
    CREATE TABLE IF NOT EXISTS rondas_rascunhos(seq INTEGER PRIMARY KEY,dados TEXT NOT NULL CHECK(json_valid(dados))) STRICT;`)
  const ultimos = estudos(
    db,
    pesquisas.map((p) => p.alvo.id),
  )
  const ler = db.prepare(
    `SELECT f.trabalho,
    EXISTS (SELECT 1 FROM historico h WHERE h.ficha=f.id AND h.versao=1 AND h.autor='investigação automática')
    AND NOT EXISTS (SELECT 1 FROM historico h WHERE h.ficha=f.id AND h.versao>1 AND h.acao<>'Investigação privada') AS automatica
    FROM fichas f WHERE f.id=? AND f.versao=? AND ` + condicaoPrivada,
  )
  const protegidos = existe(db, 'edicao_rascunhos')
    ? db.prepare('SELECT campos FROM edicao_rascunhos WHERE ficha=?')
    : undefined
  const atualizar = db.prepare(`UPDATE fichas SET trabalho=?,versao=versao+1,atualizada=?
    WHERE id=? AND versao=? AND estado='Rascunho' AND publicada IS NULL AND visivel IS NULL`)
  const historico = db.prepare(`INSERT INTO historico(ficha,versao,autor,instante,acao,motivo)
    VALUES(?,?,'agente editorial',?,'Investigação privada',?)`)
  const registar = db.prepare('INSERT OR REPLACE INTO estudos_rascunhos VALUES(?,?)')
  for (const p of pesquisas) {
    const { id, versao } = p.alvo
    const row = ler.get(id, versao)
    if (!row) {
      rel.conflitos++
      continue
    }
    const antes = JSON.parse(String(row.trabalho)) as Ficha
    const bloqueados = new Set<string>(JSON.parse(String(protegidos?.get(id)?.campos ?? '[]')))
    const { f, estudo } = preparar(antes, p, notas.get(id), ultimos.get(id), !!row.automatica, bloqueados)
    rel.analisados++
    if (estudo.alterados.length) {
      try {
        validar(f, false)
      } catch (e) {
        if (!(e instanceof ErroEditorial)) throw e
        estudo.alterados = []
        estudo.ultimaAlteracao = ultimos.get(id)?.ultimaAlteracao
        estudo.lacunas = [...lacunas(antes), e.message]
        registar.run(id, JSON.stringify(estudo))
        continue
      }
      if (!atualizar.run(JSON.stringify(f), estudo.quando, id, versao).changes) {
        rel.conflitos++
        continue
      }
      db.prepare('INSERT INTO anteriores_rascunhos VALUES(?,?,?)').run(id, versao, String(row.trabalho))
      db.prepare(
        'DELETE FROM anteriores_rascunhos WHERE ficha=? AND versao NOT IN (SELECT versao FROM anteriores_rascunhos WHERE ficha=? ORDER BY versao DESC LIMIT 3)',
      ).run(id, id)
      estudo.versao = versao + 1
      historico.run(
        id,
        estudo.versao,
        estudo.quando,
        'Campos atualizados pelo agente · ' + estudo.alterados.join(', ') + '.',
      )
      rel.alterados++
    }
    if (!estudo.lacunas.length) rel.completos++
    registar.run(id, JSON.stringify(estudo))
  }
  db.prepare('INSERT INTO rondas_rascunhos(dados) VALUES(?)').run(
    JSON.stringify({ ...rel, quando: new Date().toISOString(), manual, falharam }),
  )
  db.exec(
    'DELETE FROM rondas_rascunhos WHERE seq NOT IN (SELECT seq FROM rondas_rascunhos ORDER BY seq DESC LIMIT 30)',
  )
  return rel
}
