import type { APIRoute } from 'astro'
import { dominioDev, armazenamentoDev } from '../../server/ambiente.ts'
import { abrirRecolha, Conflito, Indisponivel } from '../../server/vercel.ts'
import { responderMcp } from '../../server/transporte-mcp.ts'
import { guardarPistas } from '../../server/pistas.ts'
import { autorizarGrok, contabilizarGrok, limiteGrok, obterChaveGrok } from '../../server/grok-acesso.ts'
import { esquemaGrok, validarGrok } from '../../server/grok-pistas.ts'

export const prerender = false
const ferramenta = {
  name: 'submeter_pistas_grok',
  description:
    'Submit up to five unverified public leads related to Portugal to the private Brechas.pt DEV queue. Use the original public article or X post first. Omit personal data, credentials and leaked material. Defaults to dry_run=true. Only set false with explicit permission. Never publishes or runs collection.',
  inputSchema: esquemaGrok,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}
const recusar = () =>
  new Response(null, { status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="brechas-dev"' } })
const erro = (text: string) => ({ isError: true, content: [{ type: 'text', text }] })

// Proteção adicional por instância, antes de descarregar a réplica para validar
// uma chave bem formada. A proteção da Vercel mantém-se na entrada do Preview.
let inicioJanela = 0
let tentativas = 0

export const ALL: APIRoute = async ({ request, locals, url }) => {
  const { log } = locals
  const origem = dominioDev(process.env)
  if (!locals.dev || locals.semEdicao || !armazenamentoDev(process.env) || url.origin !== origem)
    return new Response(null, { status: 404 })
  if (url.search || (request.headers.has('origin') && request.headers.get('origin') !== origem))
    return new Response(null, { status: 403 })
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  log?.fase('acesso')
  const chave = obterChaveGrok(request.headers)
  if (!chave) return recusar()
  const agora = Date.now()
  if (agora - inicioJanela >= 60_000 || agora < inicioJanela) {
    inicioJanela = agora
    tentativas = 0
  }
  if (tentativas >= 8) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
  const janela = inicioJanela
  tentativas++

  // Autenticação, deduplicação e escrita usam a mesma versão isolada. A rotação
  // concorrente da chave invalida a escrita através do ETag da réplica.
  log?.fase('leitura')
  const edicao = await abrirRecolha(log).catch(() => {
    throw new Indisponivel()
  })
  const { db } = edicao
  try {
    log?.fase('acesso')
    const acesso = autorizarGrok(db, chave)
    if (!acesso) return recusar()
    if (janela === inicioJanela) tentativas--
    log?.fase('aplicacao')
    return await responderMcp(request, {
      publica: false,
      servidor: { name: 'brechas-pt-grok-dev', title: 'Brechas.pt · Grok DEV', version: '1.0.0' },
      ferramenta,
      async executar(args) {
        let lote
        try {
          lote = validarGrok(args)
        } catch {
          log?.pistasGrok('invalida')
          return erro(
            'Invalid batch. Check totals, PT scope, dates, validation flag and public source URLs. Nothing saved.',
          )
        }
        const { simular, pistas, total } = lote
        if (!simular && !acesso.escrita) {
          log?.pistasGrok('sem_permissao', total)
          return erro('This key only allows dry_run=true.')
        }
        log?.fase('integracao')
        // A simulação valida apenas o lote. Não permite sondar referências da fila privada.
        const novas =
          !simular && pistas.length
            ? guardarPistas(
                db,
                [{ id: 'grok', nome: 'Grok', lidas: total, selecionadas: [], falhou: false, pistas }],
                undefined,
                undefined,
                'apenas-inserir',
              )
            : 0
        if (novas > 0) {
          if (acesso.inseridas + novas > limiteGrok) {
            log?.pistasGrok('limite', total)
            return erro('DEV test quota reached. Nothing saved.')
          }
          log?.fase('escrita')
          contabilizarGrok(db, novas)
          await edicao.confirmar()
        }
        const repetidas = total - (simular ? pistas.length : novas)
        log?.pistasGrok(simular ? 'simulacao' : 'concluida', total, novas, repetidas)
        const dados = {
          environment: 'dev',
          dry_run: simular,
          received: total,
          inserted: novas,
          duplicates: repetidas,
          unique_in_batch: pistas.length,
        }
        return { structuredContent: dados, content: [{ type: 'text', text: JSON.stringify(dados) }] }
      },
    })
  } catch (e) {
    if (e instanceof Conflito) throw e
    throw new Indisponivel()
  } finally {
    db.close()
  }
}
