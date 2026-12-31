import { randomBytes } from 'node:crypto'
import { getVercelOidcToken } from '@vercel/oidc'
import { leerCuerpo } from '../../src/data/cuerpo.ts'
import { assinar, portal } from '../../src/server/grok-oauth.ts'
import { esquemaGrok, prefixoGrok, validarGrok } from '../../src/server/grok-pistas.ts'
import { responderMcp } from '../../src/server/transporte-mcp.ts'

export type Medidas = {
  estado: string
  recebidas: number
  repetidas: number
  inseridas?: number
  ensaio?: string
  relidas?: number | null
}
type Pistas = ReturnType<typeof validarGrok>['pistas']
const erro = (text: string) => ({ isError: true, content: [{ type: 'text', text }] })

// URL fixa, sem reencaminhar cookies, token do Grok ou campos opcionais.
// O serviço MCP nunca recebe as credenciais do armazenamento editorial.
export async function enviarPistas(segredo: string, pistas?: Pistas) {
  const oidc = await getVercelOidcToken()
  if (!oidc) throw Error()
  const leads = (pistas ?? []).map((p) => ({
    country: 'PT',
    title: p.titulo.slice(prefixoGrok.length),
    publication_date: p.data,
    sources: [{ url: p.fonte }],
    requires_editorial_validation: true,
  }))
  const body = JSON.stringify({
    operacao: pistas ? 'entregar' : 'verificar',
    instante: Date.now(),
    nonce: randomBytes(16).toString('hex'),
    lote: {
      source: 'grok',
      status: leads.length ? 'success' : 'no_results',
      total_leads: leads.length,
      leads,
      dry_run: false,
    },
  })
  const r = await fetch(portal + '/api/grok-pistas', {
    method: 'POST',
    signal: AbortSignal.timeout(12000),
    redirect: 'error',
    cache: 'no-store',
    headers: {
      'content-type': 'application/json',
      'x-vercel-trusted-oidc-idp-token': oidc,
      'x-pistas-grok': assinar(segredo, 'fila:' + body),
    },
    body,
  })
  if (r.status === 429) return 'limite'
  if (r.status !== 200 || !r.headers.get('content-type')?.startsWith('application/json')) throw Error()
  const bytes = await leerCuerpo(r, 1024)
  if (!bytes) throw Error()
  const dados = JSON.parse(new TextDecoder().decode(bytes))
  if (dados.ambiente !== 'dev') throw Error()
  if (!pistas && dados.pronta === true) return 'pronta'
  if (
    !pistas ||
    !Number.isSafeInteger(dados.inseridas) ||
    dados.inseridas < 0 ||
    dados.inseridas > pistas.length
  )
    throw Error()
  return dados.inseridas as number
}

const ferramenta = {
  name: 'submeter_pistas_grok',
  description:
    'Envia até cinco pistas públicas de Portugal para revisão na fila privada de DEV. Só guarda com dry_run=false. Por omissão simula. Nunca publica nem inicia recolhas. Omite dados pessoais, credenciais e material obtido ilicitamente.',
  inputSchema: esquemaGrok,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}

export function receberPistas(req: Request, segredo: string, medir: (m: Medidas) => void) {
  return responderMcp(req, {
    publica: false,
    servidor: { name: 'brechas-pt-pistas-dev', title: 'Brechas.pt · Pistas DEV', version: '1.0.0' },
    ferramenta,
    async executar(args) {
      let lote
      try {
        lote = validarGrok(args)
      } catch {
        medir({ estado: 'invalida', recebidas: 0, repetidas: 0 })
        return erro('Lote inválido. Nenhuma pista guardada.')
      }
      const { total, simular, pistas } = lote
      let inseridas = 0
      if (!simular && total) {
        const resposta = await enviarPistas(segredo, pistas).catch(() => undefined)
        if (typeof resposta !== 'number') {
          const limite = resposta === 'limite'
          medir({
            estado: limite ? 'limite' : 'sem_confirmacao',
            recebidas: total,
            repetidas: total - pistas.length,
          })
          return erro(
            limite
              ? 'Limite diário de pistas de DEV atingido.'
              : 'Gravação não confirmada pela fila privada de DEV. Verifica o backoffice.',
          )
        }
        inseridas = resposta
      }
      const repetidas = total - (simular ? pistas.length : inseridas)
      medir({
        estado: simular ? 'simulacao' : total ? 'concluida' : 'sem_pistas',
        recebidas: total,
        inseridas,
        repetidas,
      })
      const dados = {
        environment: 'dev',
        dry_run: simular,
        received: total,
        inserted: inseridas,
        duplicates: repetidas,
        unique_in_batch: pistas.length,
      }
      return { structuredContent: dados, content: [{ type: 'text', text: JSON.stringify(dados) }] }
    },
  })
}
