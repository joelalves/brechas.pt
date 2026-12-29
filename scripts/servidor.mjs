import { createServer } from 'node:http'

process.env.ASTRO_NODE_AUTOSTART = 'disabled'
const { handler } = await import('../dist/server/entry.mjs')
const porta = Number(process.env.PORT || 4321)
const host = process.env.HOST || '127.0.0.1'
if (!process.env.BRECHAS_ORIGIN && !['127.0.0.1', 'localhost'].includes(host)) {
  throw Error(
    'Para escutar fora de localhost, configura BRECHAS_ORIGIN com a origem HTTPS no build e no arranque.',
  )
}
const servidor = createServer({ requestTimeout: 30000, headersTimeout: 15000 }, handler)
servidor.listen(porta, host, () =>
  console.log('Brechas.pt disponível em ' + (process.env.BRECHAS_ORIGIN || 'http://' + host + ':' + porta)),
)
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => servidor.close())
