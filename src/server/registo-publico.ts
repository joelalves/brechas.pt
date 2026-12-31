import { base } from './db.ts'
import { publicadas } from './editorial.ts'
import { associarMarcas, marcasPublicas } from './marcas.ts'
import { consultar, exemplos, Indisponivel } from './vercel.ts'

// O middleware já verificou o ambiente. Os endpoints só pedem os dados
// depois de validar a operação e os argumentos.
export async function lerRegisto(locals: App.Locals) {
  locals.log?.fase('leitura')
  const fichas = !import.meta.env.BRECHAS_VERCEL
    ? associarMarcas(base(), publicadas(base()))
    : locals.demonstracao
      ? exemplos
      : await consultar(locals.log).catch(() => {
          throw new Indisponivel()
        })
  locals.log?.fase('aplicacao')
  // Uma alegação só aparece nos canais que a identificam como tal.
  return {
    marcas: marcasPublicas.get(fichas),
    publicacoes: fichas.filter((f) => !f.emInvestigacao),
    emInvestigacao: fichas.filter((f) => f.emInvestigacao),
  }
}
