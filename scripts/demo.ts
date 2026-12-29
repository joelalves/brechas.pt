import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abrir } from '../src/server/db.ts'
import { alterar, criar } from '../src/server/editorial.ts'
import { definirConta } from '../src/server/auth.ts'
import { amostra } from './amostra.ts'

const pasta = mkdtempSync(join(tmpdir(), 'brechas-demo-'))
try {
  const caminho = join(pasta, 'demo.sqlite')
  const db = abrir(caminho)
  const segredo = randomBytes(18).toString('base64url')
  await definirConta(db, 'editor', segredo)
  for (const ficha of amostra) {
    const id = criar(db, ficha, 'demonstração')
    alterar(db, id, 1, 'demonstração', { acao: 'rever' })
    alterar(db, id, 2, 'demonstração', { acao: 'aprovar', conferido: true })
    alterar(db, id, 3, 'demonstração', { acao: 'publicar' })
  }
  db.close()
  console.log('Demonstração local temporária. Os dados desta sessão serão eliminados no final.')
  console.log('Backoffice em /admin  ·  Utilizador editor  ·  Palavra-passe temporária ' + segredo)
  const filho = spawn(process.execPath, ['scripts/servidor.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, BRECHAS_DB: caminho, BRECHAS_DEMO: '1', BRECHAS_ORIGIN: '', HOST: '127.0.0.1' },
  })
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => filho.kill(sig))
  process.exitCode = await new Promise<number>((res) => filho.once('exit', (code) => res(code ?? 0)))
} finally {
  rmSync(pasta, { recursive: true, force: true })
}
