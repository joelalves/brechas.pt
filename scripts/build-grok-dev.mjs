import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'
import pacote from '../package.json' with { type: 'json' }

const raiz = fileURLToPath(new URL('../', import.meta.url))
const destino = join(raiz, '.vercel/grok-dev')
const catalogo = 'docs/brechas-pt-fontes.json'
const blob = pacote.dependencies['@vercel/blob']
const oidc = pacote.dependencies['@vercel/oidc']
if (!/^\d+\.\d+\.\d+$/.test(oidc)) throw Error('A versão de @vercel/oidc tem de ser exata.')
if (!/^\d+\.\d+\.\d+$/.test(blob)) throw Error('A versão de @vercel/blob tem de ser exata.')

// O validador só precisa das datas e dos endereços públicos do catálogo.
const fontes = {
  name: 'fontes-grok',
  async load(id) {
    if (id !== join(raiz, catalogo)) return
    const { dias_recentes, fuso, fontes } = JSON.parse(await readFile(id, 'utf8'))
    return {
      moduleType: 'json',
      code: JSON.stringify({
        dias_recentes,
        fuso,
        fontes: fontes.map(({ url, indice, formato, ativa, tipo }) => ({
          url,
          indice,
          formato,
          ativa,
          tipo,
        })),
      }),
    }
  },
}

const externo = (id) => id === '@vercel/blob' || id === '@vercel/oidc' || isBuiltin(id)
const importaSQLite = new Set()
const compilacao = await rolldown({
  input: join(raiz, 'scripts/grok-dev/servico.ts'),
  platform: 'node',
  external(id, importer) {
    if (id === 'node:sqlite') importaSQLite.add(importer)
    return externo(id)
  },
  treeshake: { moduleSideEffects: false },
  plugins: [fontes],
})
const { output } = await compilacao.generate({ format: 'esm' }).finally(() => compilacao.close())
const [api] = output
if (
  output.length !== 1 ||
  api.type !== 'chunk' ||
  !api.exports.includes('default') ||
  api.dynamicImports.length ||
  !api.imports.every(externo)
)
  throw Error('Esperava uma única função ESM autónoma para o Grok DEV.')

// Verificar o código que sobrou depois de eliminar as funções editoriais e de escrita.
const permitidos = new Set([
  catalogo,
  'src/data/cuerpo.ts',
  'src/data/pesquisa.ts',
  'src/server/grok-oauth.ts',
  'src/server/grok-pistas.ts',
  'src/server/grok-simulacao.ts',
  'src/server/observacao.ts',
  'src/server/pistas.ts',
  'src/server/transporte-mcp.ts',
  'scripts/grok-dev/servico.ts',
  'scripts/grok-dev/estado.ts',
  'scripts/grok-dev/pistas.ts',
  'scripts/grok-dev/teste.ts',
])
for (const id of Object.keys(api.modules)) {
  const nome = relative(raiz, id).split(sep).join('/')
  if (importaSQLite.has(id) && nome !== 'scripts/grok-dev/teste.ts')
    throw Error('Apenas o ensaio isolado pode importar SQLite.')
  if (!permitidos.has(nome) && !nome.startsWith('node_modules/zod/'))
    throw Error('Módulo inesperado na função Grok DEV: ' + nome)
}
if (
  /\b(?:guardarPistas|abrirRecolha|abrirEdicao|BRECHAS_DEV_BLOB_STORE_ID|BRECHAS_ADMIN_PASSWORD)\b|brechas-pt-dev\//.test(
    api.code,
  )
)
  throw Error('A função Grok DEV não pode incluir acesso à base de dados editorial.')

// O SQLite do ensaio só pode abrir bases em memória. O módulo editorial
// permanece excluído e a função não recebe qualquer caminho do cliente.
if (/new DatabaseSync\((?!":memory:"\))/.test(api.code))
  throw Error('O ensaio só pode abrir SQLite em memória.')
if (!api.code.includes('node:sqlite') || !api.code.includes('testes/grok/'))
  throw Error('A base do ensaio isolado está em falta.')
const json = (valor) => JSON.stringify(valor, null, 2) + '\n'
const ficheiros = new Map([
  ['api/index.mjs', api.code],
  [
    'package.json',
    json({
      private: true,
      type: 'module',
      engines: { node: '24.x' },
      dependencies: { '@vercel/blob': blob, '@vercel/oidc': oidc },
    }),
  ],
  ['vercel.json', json({ regions: ['cdg1'], rewrites: [{ source: '/(.*)', destination: '/api/index' }] })],
])
await mkdir(join(destino, 'api'), { recursive: true })
for (const item of await readdir(destino, { recursive: true, withFileTypes: true })) {
  const nome = relative(destino, join(item.parentPath, item.name)).split(sep).join('/')
  if (nome === 'api' ? !item.isDirectory() : !item.isFile() || !ficheiros.has(nome))
    throw Error('Conteúdo inesperado em .vercel/grok-dev: ' + nome)
}
for (const [nome, conteudo] of ficheiros) await writeFile(join(destino, nome), conteudo)
