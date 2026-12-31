import { esquemaGrok, validarGrok } from './grok-pistas.ts'
import { responderMcp } from './transporte-mcp.ts'

const ferramenta = {
  name: 'submeter_pistas_grok',
  description:
    'Simula a receção de até cinco pistas públicas sobre Portugal em DEV. Indica primeiro o artigo original ou a publicação no X. Omite dados pessoais, credenciais e material divulgado ilicitamente. Só aceita dry_run=true. Não guarda pistas, não publica nem inicia recolhas.',
  inputSchema: {
    ...esquemaGrok,
    properties: {
      ...esquemaGrok.properties,
      dry_run: { type: 'boolean', const: true, default: true },
    },
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}
const erro = (text: string) => ({ isError: true, content: [{ type: 'text', text }] })

/** Recebe pedidos já autenticados. A simulação só compara pistas do próprio lote. */
export async function simularMcpGrok(
  request: Request,
  observar?: (estado: 'simulacao' | 'invalida' | 'sem_permissao', recebidas: number, repetidas: number) => void,
): Promise<Response> {
  return responderMcp(request, {
    publica: false,
    servidor: { name: 'brechas-pt-grok-dev', title: 'Brechas.pt · Grok DEV', version: '1.0.0' },
    ferramenta,
    async executar(args) {
      let lote
      try {
        lote = validarGrok(args)
      } catch {
        observar?.('invalida', 0, 0)
        return erro('Lote inválido. Verifica as contagens, o país, as datas e as fontes públicas. Nada foi guardado.')
      }
      const { simular, total, pistas } = lote
      if (!simular) {
        observar?.('sem_permissao', total, 0)
        return erro('Esta ligação só permite dry_run=true. Nada foi guardado.')
      }
      const repetidas = total - pistas.length
      observar?.('simulacao', total, repetidas)
      const dados = {
        environment: 'dev',
        dry_run: true,
        received: total,
        inserted: 0,
        duplicates: repetidas,
        unique_in_batch: pistas.length,
      }
      return { structuredContent: dados, content: [{ type: 'text', text: JSON.stringify(dados) }] }
    },
  })
}
