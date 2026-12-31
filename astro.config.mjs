import { defineConfig, passthroughImageService } from 'astro/config'
import node from '@astrojs/node'
import vercel from '@astrojs/vercel'
import { readdirSync } from 'node:fs'

const cloud = process.env.VERCEL === '1' || process.env.BRECHAS_VERCEL === '1'
const origin = process.env.BRECHAS_ORIGIN
const url = origin ? new URL(origin) : null
if (url && (url.origin !== origin || url.protocol !== 'https:'))
  throw Error('Usa uma origem HTTPS sem barra final.')

const dominios = [
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
]
const allowedDomains = [
  ...(url ? [{ protocol: 'https', hostname: url.hostname, port: url.port || '443' }] : []),
  ...(cloud ? dominios.filter(Boolean).map((hostname) => ({ hostname, protocol: 'https' })) : []),
  ...(!url && !cloud
    ? [
        { hostname: '127.0.0.1', protocol: 'http' },
        { hostname: 'localhost', protocol: 'http' },
      ]
    : []),
]

export default defineConfig({
  output: 'server',
  adapter: cloud ? vercel() : node({ mode: 'standalone' }),
  // Os ícones e logótipos são pré-renderizados. A função não transforma imagens em cada pedido.
  image: { service: passthroughImageService() },
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'never' },
  security: { checkOrigin: true, ...(allowedDomains.length ? { allowedDomains } : {}) },
  vite: {
    build: { assetsInlineLimit: 0 },
    define: {
      'import.meta.env.BRECHAS_VERCEL': JSON.stringify(cloud),
      // Na Vercel os ficheiros estáticos são servidos fora da função.
      __BRECHAS_LOGOS__: JSON.stringify(readdirSync(new URL('./public/logos/', import.meta.url))),
    },
    server: { fs: { deny: ['**/.env*', '**/*.{pem,key}', '**/.git/**', '**/var/**', '**/*.sqlite*'] } },
  },
})
