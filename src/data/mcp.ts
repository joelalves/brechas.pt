import { filtrosCoima } from './sancoes.ts'
import { filtrar, type Publicacao } from './registro.ts'
import { linhaPublica } from './publico.ts'
export interface Catalogo {
  base: string
  fichas: () => Promise<Publicacao[]>
}
export class ArgumentoInvalido extends Error {}
export const herramienta = {
  name: 'pesquisar_brechas',
  description:
    'Pesquisa notícias públicas sobre incidentes em Portugal por entidade, setor, ano, risco, categoria de dados ou situação da coima. O nome ou identificador exato da entidade tem prioridade. Cita a ficha e distingue as notícias por validar. Não consultes dados pessoais.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      q: { type: 'string', maxLength: 100 },
      ano: { type: 'string', pattern: '^[0-9]{4}$' },
      risco: { type: 'string' },
      setor: { type: 'string' },
      dados: { type: 'string' },
      coima: { type: 'string', enum: Object.keys(filtrosCoima) },
      limite: { type: 'integer', minimum: 1, maximum: 30 },
    },
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}
export async function buscar(args: Record<string, unknown>, site: Catalogo) {
  const limite = args.limite ?? 10
  if (typeof limite !== 'number' || !Number.isInteger(limite) || limite < 1 || limite > 30)
    throw new ArgumentoInvalido('Indica um limite entre 1 e 30.')
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(args)) {
    if (k === 'limite') continue
    if (
      !Object.hasOwn(herramienta.inputSchema.properties, k) ||
      typeof v !== 'string' ||
      v.length > 100 ||
      (k === 'coima' && !Object.hasOwn(filtrosCoima, v)) ||
      (k === 'ano' && !/^[0-9]{4}$/.test(v))
    )
      throw new ArgumentoInvalido('Filtro inválido.')
    p.set(k, v)
  }
  const lista = filtrar(await site.fichas(), p)
  return { total: lista.length, resultados: lista.slice(0, limite).map((f) => linhaPublica(f, site.base)) }
}
