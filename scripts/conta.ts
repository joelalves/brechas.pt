import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { base } from '../src/server/db.ts'
import { definirConta } from '../src/server/auth.ts'

async function pedir() {
  const entrada = process.stdin
  if (!entrada.isTTY) {
    let v = ''
    for await (const bloco of entrada) v += bloco
    return v.replace(/\r?\n$/, '')
  }
  const mudo = new Writable({
    write(_chunk, _enc, cb) {
      cb()
    },
  })
  const rl = createInterface({ input: entrada, output: mudo, terminal: true })
  try {
    process.stdout.write('Frase-passe (15 a 256 caracteres, oculta)  ')
    const senha = await rl.question('')
    process.stdout.write('\nRepete a frase-passe  ')
    const outra = await rl.question('')
    process.stdout.write('\n')
    if (senha !== outra) throw Error('As frases não coincidem.')
    return senha
  } finally {
    rl.close()
  }
}
try {
  const nome = process.argv[2]?.toLowerCase()
  if (!nome) throw Error('Indica o nome da conta. Exemplo — npm run conta -- editor')
  const db = base()
  if (db.prepare('SELECT 1 FROM contas WHERE nome=?').get(nome) && process.argv[3] !== '--alterar')
    throw Error('A conta já existe. Para alterar a frase-passe e terminar as sessões acrescenta --alterar.')
  await definirConta(db, nome, await pedir())
  console.log('Conta configurada para ' + nome + '.')
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
}
