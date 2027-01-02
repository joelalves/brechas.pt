import { normalizar } from '../data/busqueda.ts'
import { grupoEntidade, idMarca, marcaEntidade } from '../data/logotipos.ts'
import type { Ficha, Publicacao } from '../data/registro.ts'
import { tamanhoBase, type Base } from './db.ts'
import { LIMITE_BLOB } from './limite-blob.ts'
import { origemOficial } from './origens-marca.ts'
import { obterMarca } from './marca-remota.ts'
import { dominioMarca } from './marca-wikidata.ts'
import type { Resultado } from './fontes.ts'

const dia = 86_400_000
const limite = 384 * 1024
const existe = (db: Base) =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='marcas_agente'").get()
const resumo = () => ({ procuradas: 0, guardadas: 0, semCorrespondencia: 0, falhas: 0, adiadas: 0 })
type Candidata = { nome: string; url?: string; dominios?: string[] }
type Opcoes = { investigacao?: { entidade: string }[]; apenasPrivadas?: boolean }
type Tentativa = Candidata & { imagem?: Awaited<ReturnType<typeof obterMarca>>; falhou?: boolean }
export type PlanoMarcas = { agora: number; tentativas: Tentativa[]; balanco: ReturnType<typeof resumo> }

// Chave completa, sem a truncagem dos slugs. Só pesquisar por nome no catálogo
// público quando a entidade já estiver publicada. Nunca enviar pistas ou rascunhos.
function candidatas(db: Base, canais: Resultado[] = [], opcoes: Opcoes = {}) {
  const lista = new Map<string, Candidata>()
  function juntar(
    { entidade: nome, logotipo, fontes }: Pick<Ficha, 'entidade' | 'logotipo' | 'fontes'>,
    publicada: boolean,
  ) {
    if (marcaEntidade(nome, logotipo) || grupoEntidade(nome)) return
    const id = idMarca(nome)
    const chave = normalizar(nome)
    if (lista.get(chave)?.url) return
    let url = origemOficial(id)
    if (!url)
      for (const fonte of fontes) {
        const codigo = /^https:\/\/haveibeenpwned\.com\/Breach\/([a-zA-Z0-9_-]{1,90})$/.exec(fonte)?.[1]
        if (codigo && normalizar(codigo).replace(/[-_]/g, '') === id.replaceAll('-', '')) {
          url = 'https://logos.haveibeenpwned.com/' + codigo + '.png'
          break
        }
      }
    if (url) lista.set(chave, { nome, url })
    else if (publicada) {
      const hosts = fontes.map(dominioMarca).filter((h) => !!h)
      const dominios = [...new Set([...(lista.get(chave)?.dominios ?? []), ...hosts])].sort()
      lista.set(chave, { nome, dominios })
    }
  }
  // Dar prioridade às novas fichas. Para um rascunho só se pode pedir
  // uma imagem de endereço fixo já verificado, sem enviar o nome ou as fontes.
  if (!opcoes.apenasPrivadas)
    for (const canal of canais) if (!canal.falhou) for (const f of canal.selecionadas) juntar(f, false)
  for (const { entidade } of opcoes.investigacao ?? []) juntar({ entidade, fontes: [] }, false)
  for (const f of db
    .prepare(
      `SELECT f.trabalho->>'$.entidade' AS nome, f.trabalho->>'$.logotipo' AS logo
      FROM fichas f JOIN historico h ON h.ficha=f.id AND h.versao=1
      WHERE f.estado='Rascunho' AND f.visivel IS NULL AND f.publicada IS NULL
      AND h.autor='investigação automática' ORDER BY h.seq DESC`,
    )
    .iterate())
    juntar({ entidade: String(f.nome), logotipo: String(f.logo ?? ''), fontes: [] }, false)
  if (opcoes.apenasPrivadas) return lista
  for (const f of db
    .prepare(
      `SELECT visivel->>'$.entidade' AS nome, visivel->>'$.logotipo' AS logo,
    visivel->'$.fontes' AS fontes FROM fichas WHERE visivel IS NOT NULL ORDER BY publicada DESC`,
    )
    .iterate()) {
    juntar(
      {
        entidade: String(f.nome),
        logotipo: f.logo ? String(f.logo) : undefined,
        fontes: JSON.parse(String(f.fontes)) ?? [],
      },
      true,
    )
  }
  return lista
}

function espaco(db: Base) {
  if (tamanhoBase(db) >= LIMITE_BLOB * 0.75) return 0
  return existe(db)
    ? limite -
        Number(db.prepare('SELECT coalesce(sum(length(imagem)),0) AS bytes FROM marcas_agente').get()!.bytes)
    : limite
}

export async function prepararMarcas(
  db: Base,
  canais: Resultado[],
  agora = Date.now(),
  opcoes: Opcoes = {},
): Promise<PlanoMarcas> {
  const balanco = resumo()
  const plano: PlanoMarcas = { agora, balanco, tentativas: [] }
  try {
    const lista = candidatas(db, canais, opcoes)
    if (!lista.size) return plano
    if (existe(db)) {
      for (const f of db
        .prepare('SELECT chave, imagem IS NOT NULL AS pronta, repetir FROM marcas_agente')
        .iterate()) {
        const chave = String(f.chave)
        if (!lista.has(chave)) continue
        if (f.pronta) lista.delete(chave)
        else if (Number(f.repetir) > agora) {
          lista.delete(chave)
          balanco.adiadas++
        }
      }
    }
    const lote = [...lista.values()].slice(0, espaco(db) >= 8192 ? 3 : 0)
    balanco.adiadas += lista.size - lote.length
    if (!lote.length) return plano
    const signal = AbortSignal.timeout(8000)
    // Um só pedido para dois nomes com a mesma origem na mesma ronda.
    const pedidos = new Map<string, ReturnType<typeof obterMarca>>()
    plano.tentativas = await Promise.all(
      lote.map(async (f) => {
        const chave = f.url ?? f.nome
        const pedido = pedidos.get(chave) ?? obterMarca(f.nome, f.url, signal, f.dominios)
        pedidos.set(chave, pedido)
        try {
          return { ...f, imagem: await pedido }
        } catch {
          return { ...f, falhou: true }
        }
      }),
    )
    balanco.procuradas = lote.length
  } catch {
    balanco.falhas++
  }
  return plano
}

// Aplicar ao estado atual, incluindo uma possível edição concorrente. A mesma
// recolha pode repetir o PUT condicional, sem refazer os pedidos de imagens.
export function guardarMarcas(db: Base, plano: PlanoMarcas) {
  const balanco = { ...plano.balanco }
  if (!plano.tentativas.length) return balanco
  db.exec('SAVEPOINT logotipos')
  try {
    const lista = candidatas(db)
    let livre = espaco(db)
    db.exec(`CREATE TABLE IF NOT EXISTS marcas_agente (
      chave TEXT PRIMARY KEY, imagem BLOB CHECK(length(imagem)<=8192), origem TEXT,
      instante INTEGER NOT NULL, repetir INTEGER NOT NULL
    ) STRICT, WITHOUT ROWID`)
    const guardar = db.prepare(`INSERT INTO marcas_agente VALUES (?,?,?,?,?)
      ON CONFLICT(chave) DO UPDATE SET imagem=excluded.imagem,origem=excluded.origem,
      instante=excluded.instante,repetir=excluded.repetir
      WHERE marcas_agente.imagem IS NULL AND marcas_agente.repetir<=excluded.instante`)
    for (const t of plano.tentativas) {
      const chave = normalizar(t.nome)
      const atual = lista.get(chave)
      if (
        !atual ||
        atual.url !== t.url ||
        atual.dominios?.join(',') !== t.dominios?.join(',') ||
        livre < (t.imagem?.webp.length ?? 1)
      ) {
        balanco.adiadas++
        continue
      }
      const repetir = t.imagem ? 0 : plano.agora + (t.falhou ? dia : 7 * dia)
      if (!guardar.run(chave, t.imagem?.webp ?? null, t.imagem?.origem ?? null, plano.agora, repetir).changes)
        continue
      if (t.imagem) {
        livre -= t.imagem.webp.length
        balanco.guardadas++
      } else if (t.falhou) balanco.falhas++
      else balanco.semCorrespondencia++
    }
    db.exec(
      'DELETE FROM marcas_agente WHERE imagem IS NULL AND chave IN (SELECT chave FROM marcas_agente WHERE imagem IS NULL ORDER BY instante DESC LIMIT -1 OFFSET 256)',
    )
    if (tamanhoBase(db) >= LIMITE_BLOB * 0.75) throw Error('Limite das marcas')
    db.exec('RELEASE logotipos')
    return balanco
  } catch {
    db.exec('ROLLBACK TO logotipos; RELEASE logotipos')
    return { ...plano.balanco, falhas: plano.balanco.falhas + plano.tentativas.length }
  }
}

// A projeção segue a vida da versão pública em cache. Nunca serializar imagens
// nas fichas, nos dados abertos, na análise do agente ou no histórico editorial.
export const marcasPublicas = new WeakMap<Publicacao[], ReadonlyMap<string, string>>()
export function associarMarcas(db: Base, fichas: Publicacao[]) {
  const marcas = imagensDasFichas(db, fichas)
  if (marcas) marcasPublicas.set(fichas, marcas)
  return fichas
}

export function imagensDasFichas(db: Base, fichas: Ficha[]) {
  if (!existe(db)) return
  // Uma entidade pode ter muitas notícias. Avaliar as escolhas editoriais por
  // ficha, mas só normalizar e associar cada nome em falta uma vez por versão.
  const emFalta = new Set<string>()
  for (const f of fichas) {
    if (!emFalta.has(f.entidade) && !marcaEntidade(f.entidade, f.logotipo) && !grupoEntidade(f.entidade))
      emFalta.add(f.entidade)
  }
  const nomes = Map.groupBy(emFalta, normalizar)
  if (!nomes.size) return
  const marcas = new Map<string, string>()
  const imagens = db.prepare(
    'SELECT chave, imagem FROM marcas_agente WHERE imagem IS NOT NULL AND chave IN (SELECT value FROM json_each(?))',
  )
  for (const r of imagens.iterate(JSON.stringify([...nomes.keys()]))) {
    const src = 'data:image/webp;base64,' + Buffer.from(r.imagem as Uint8Array).toString('base64')
    for (const nome of nomes.get(String(r.chave)) ?? []) marcas.set(nome, src)
  }
  return marcas
}
