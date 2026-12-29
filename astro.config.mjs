import { defineConfig } from 'astro/config'
import node from '@astrojs/node'
const origin = process.env.BRECHAS_ORIGIN
const url = origin ? new URL(origin) : null
if (url && (url.origin !== origin || url.protocol !== 'https:'))
  throw Error('Usa uma origem HTTPS sem barra final.')
const allowedDomains = url
  ? [{ protocol: 'https', hostname: url.hostname, port: url.port || '443' }]
  : [
      { hostname: '127.0.0.1', protocol: 'http' },
      { hostname: 'localhost', protocol: 'http' },
    ]

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'never' },
  security: { checkOrigin: true, allowedDomains },
  vite: {
    server: { fs: { deny: ['**/.env*', '**/*.{pem,key}', '**/.git/**', '**/var/**', '**/*.sqlite*'] } },
  },
})
