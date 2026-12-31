import { atualizarFilaGrok, resumoFilaGrok } from '../src/server/fila-grok.ts'
import { filaConfigurada } from '../src/server/grok-ponte.ts'
import { abrirRecolha, Conflito } from '../src/server/vercel.ts'

// Inicializar a projeção a partir da fila permanente, sem executar uma recolha.
// A releitura confirma o cursor guardado e só devolve contagens ao build.
export async function sincronizarGrokDev() {
  if (!filaConfigurada()) return { estado: 'desativada' }
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const imagem = await abrirRecolha()
    let fila
    try {
      fila = await atualizarFilaGrok(imagem.db)
      if (fila?.alterada) await imagem.confirmar()
    } catch (erro) {
      if (erro instanceof Conflito) continue
      throw erro
    } finally {
      imagem.db.close()
    }
    if (!fila) continue
    if (fila.estado === 'indisponivel') return { estado: fila.estado }
    const leitura = await abrirRecolha()
    try {
      const { cursor, pendentes } = resumoFilaGrok(leitura.db)
      if (cursor >= fila.cursor) return { estado: fila.estado, novas: fila.novas, pendentes, lotes: cursor }
    } finally {
      leitura.db.close()
    }
  }
  return { estado: 'por confirmar' }
}
