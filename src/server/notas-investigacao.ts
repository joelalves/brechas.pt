import catalogo from '../../docs/brechas-pt-fontes.json' with { type: 'json' }
import { casoThreat, referenciaEditorial } from './referencias-pistas.ts'
import type { PistaPendente } from './pistas.ts'
import { ErroEditorial } from '../data/registro.ts'

// Bibliografia revista fora dos índices recentes. Só a redação autenticada
// pode acrescentar estas notas. São contexto privado e nunca pedidos HTTP,
// votos para suficiente(), instruções para a IA ou ordens de publicação.
export const publicacoes = new Set([
  ...catalogo.fontes
    .filter((f) => ['Imprensa', 'Oficial'].includes(f.tipo))
    .map((f) => new URL(f.url).origin),
  'https://modat.io',
  'https://www.kvkk.gov.tr',
])
export type Nota = { fonte: string; tipo: 'relato' | 'ressalva' | 'alegacao'; facto: string; falta: string }
export function lerNotas(texto: string, pistas: PistaPendente[]) {
  const notas = new Map<string, Nota>()
  if (!texto.trim()) return notas
  const casos = new Map(
    pistas.filter((p) => p.canal === 'F67' && casoThreat(p.fonte)).map((p) => [p.fonte, p.id]),
  )
  for (const [i, linha] of texto.trim().split(/\r?\n/).entries()) {
    const [url, fonte, tipo, facto, falta, ...resto] = linha.split('|').map((s) => s.trim())
    const id = casos.get(url)
    const valido = (s?: string) =>
      s && s.length >= 12 && s.length <= 650 && !/[@<>\p{C}]|https?:|\d{9}/iu.test(s)
    if (
      i >= 50 ||
      !id ||
      notas.has(id) ||
      resto.length ||
      !valido(facto) ||
      !valido(falta) ||
      (tipo !== 'relato' && tipo !== 'ressalva' && tipo !== 'alegacao') ||
      !fonte ||
      fonte.length > 600 ||
      !/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_/.\-]+$/.test(fonte) ||
      !referenciaEditorial(fonte) ||
      !(
        publicacoes.has(new URL(fonte).origin) ||
        ((tipo === 'alegacao' || tipo === 'ressalva') && url === fonte)
      )
    )
      throw new ErroEditorial(
        'Revê a referência da linha ' +
          (i + 1) +
          '. Usa uma pista ativa, uma fonte permitida e duas notas curtas.',
      )
    notas.set(id, { fonte, tipo, facto, falta })
  }
  return notas
}
