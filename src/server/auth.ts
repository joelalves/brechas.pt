import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { transacao, type Base } from './db.ts'

export const duracao = 8 * 60 * 60
export interface Sessao {
  conta: string
  csrf: string
}
const aleatorio = () => randomBytes(32).toString('hex')
const digest = (v: string) => createHash('sha256').update(v).digest('hex')
const derivar = (segredo: string, sal: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(segredo, sal, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }, (erro, key) =>
      erro ? reject(erro) : resolve(key),
    ),
  )
export async function definirConta(db: Base, nome: string, segredo: string) {
  if (!/^[a-z0-9._-]{3,48}$/.test(nome))
    throw Error('Usa 3 a 48 letras minúsculas, algarismos, ponto, hífen ou sublinhado.')
  if (segredo.length < 15 || segredo.length > 256)
    throw Error('Usa uma frase-passe entre 15 e 256 caracteres.')
  const sal = aleatorio()
  const valor = (await derivar(segredo, sal)).toString('hex')
  transacao(db, () => {
    db.prepare('DELETE FROM sessoes WHERE conta=?').run(nome)
    db.prepare('INSERT OR REPLACE INTO contas(nome,sal,derivado) VALUES (?,?,?)').run(nome, sal, valor)
  })
}
export class Limite extends Error {}
let emCurso = 0
export async function entrar(db: Base, nome: string, segredo: string, ip: string) {
  const agora = Date.now()
  if (emCurso >= 2) throw new Limite()
  const chaves = [digest('ip:' + ip), digest('conta:' + nome)]
  transacao(db, () => {
    db.prepare('DELETE FROM tentativas WHERE ate<=?').run(agora)
    db.prepare('DELETE FROM sessoes WHERE expira<=?').run(agora)
    for (const chave of chaves) {
      const t = db.prepare('SELECT numero FROM tentativas WHERE chave=?').get(chave)
      if (t && Number(t.numero) >= 8) throw new Limite()
      db.prepare(
        'INSERT INTO tentativas VALUES (?,1,?) ON CONFLICT(chave) DO UPDATE SET numero=numero+1',
      ).run(chave, agora + 15 * 60 * 1000)
    }
  })
  if (nome.length > 48 || segredo.length > 256) return null
  const conta = db.prepare('SELECT sal,derivado FROM contas WHERE nome=?').get(nome)
  emCurso++
  try {
    const chave = await derivar(segredo, String(conta?.sal ?? aleatorio()))
    if (!conta || !timingSafeEqual(chave, Buffer.from(String(conta.derivado), 'hex'))) return null
    const token = aleatorio()
    return transacao(db, () => {
      // Se o operador alterou a conta durante a derivação, a sessão não é emitida.
      if (!db.prepare('SELECT 1 FROM contas WHERE nome=? AND sal=?').get(nome, conta.sal)) return null
      db.prepare('DELETE FROM tentativas WHERE chave IN (?,?)').run(...chaves)
      db.prepare('INSERT INTO sessoes VALUES (?,?,?,?)').run(
        digest(token),
        nome,
        aleatorio(),
        Date.now() + duracao * 1000,
      )
      return token
    })
  } finally {
    emCurso--
  }
}
export function sessao(db: Base, token?: string): Sessao | undefined {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return
  return db
    .prepare('SELECT conta,csrf FROM sessoes WHERE id=? AND expira>?')
    .get(digest(token), Date.now()) as Sessao | undefined
}
export function sair(db: Base, token: string) {
  db.prepare('DELETE FROM sessoes WHERE id=?').run(digest(token))
}

// A conta da Vercel é gerida pelo operador através do segredo de produção.
// Uma rotação invalida as sessões antigas antes de autorizar qualquer pedido.
let verificado: { sal: string; valor: string; segredo: string } | undefined
export async function sincronizarEditor(db: Base, segredo: string) {
  if (segredo.trim().length < 15 || segredo.length > 256) throw Error('Credencial inválida.')
  const atual = db.prepare("SELECT sal,derivado FROM contas WHERE nome='editor'").get()
  if (atual) {
    const sal = String(atual.sal),
      valor = String(atual.derivado)
    if (verificado?.sal === sal && verificado.valor === valor && verificado.segredo === segredo) return
    const chave = await derivar(segredo, sal)
    if (timingSafeEqual(chave, Buffer.from(valor, 'hex'))) {
      verificado = { sal, valor, segredo }
      return
    }
  }
  await definirConta(db, 'editor', segredo)
}
