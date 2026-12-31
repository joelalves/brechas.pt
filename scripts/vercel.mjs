import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const astro = fileURLToPath(new URL('../node_modules/astro/bin/astro.mjs', import.meta.url))
const build = spawnSync(process.execPath, [astro, 'build'], {
  env: { ...process.env, BRECHAS_VERCEL: '1' },
  stdio: 'inherit',
})
if (build.error) throw build.error
process.exitCode = build.status ?? 1
if (
  build.status === 0 &&
  process.env.VERCEL_ENV === 'preview' &&
  process.env.VERCEL_GIT_COMMIT_REF === 'dev'
) {
  // Exercitar o percurso MCP → SQLite → verificação antes de ativar o Preview.
  // Processo sem credenciais, com armazenamento e respostas das fontes em memória.
  const ensaio = spawnSync(
    process.execPath,
    ['--test', 'e2e/fila-grok.test.ts', 'e2e/agente-grok.test.ts', 'e2e/associacoes-pistas.test.ts'],
    {
      env: { TZ: 'Europe/Lisbon' },
      stdio: 'inherit',
    },
  )
  if (ensaio.error || ensaio.status !== 0) throw Error('Falhou a verificação de pistas em DEV.')
  const { iniciarDev } = await import('./replica-dev.ts')
  await iniciarDev()
  // Uma falha temporária não deve impedir o painel de voltar a tentar.
  const { sincronizarGrokDev } = await import('./sincronizar-grok-dev.ts')
  const resumo = await sincronizarGrokDev().catch(() => ({ estado: 'indisponivel' }))
  console.log('DEV · fila Grok', JSON.stringify(resumo))
}
