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
  const { iniciarDev } = await import('./replica-dev.ts')
  await iniciarDev()
}
