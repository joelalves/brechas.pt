import { BlobPreconditionFailedError, get, head, put } from '@vercel/blob'

// Um único consentimento ativo por ambiente. A autorização seguinte ou a
// revogação invalida a anterior. Só guardar resumos e parâmetros de vinculação.
export type Estado =
  | {
      tipo: 'codigo'
      resumo: string
      expira: number
      desafio: string
      cliente: string
    }
  | {
      tipo: 'acesso'
      resumo: string
      expira: number
      renovacao: {
        cliente: string
        resumo: string
        familia: string
        limite: number
        // Só o consentimento já existente não tem versão. A primeira renovação migra-o.
        versao?: 3
        migrada?: string
      }
    }
  | { tipo: 'revogado'; instante: number }
export interface Cofre {
  ler: () => Promise<Estado | undefined>
  versao: () => Promise<string>
  guardar: (valor: Estado, etag?: string) => Promise<boolean>
}
export function cofreGrok(producao: boolean): Cofre {
  const ficheiro = producao ? 'brechas-pt/grok/oauth-v1.json' : 'oauth/grok-fila-v2.json'
  return {
    async ler() {
      const item = await get(ficheiro, { access: 'private', useCache: false })
      if (!item || item.statusCode !== 200 || item.blob.size > 2048) return
      return (await new Response(item.stream).json()) as Estado
    },
    async versao() {
      // O ETag usado em PUT é o do HEAD. Lê-lo antes do GET protege também
      // contra uma revogação ou outro resgate entre os dois pedidos.
      const { etag } = await head(ficheiro)
      if (!etag) throw Error()
      return etag
    },
    async guardar(valor, etag) {
      try {
        const resultado = await put(ficheiro, JSON.stringify(valor), {
          access: 'private',
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'application/json',
          // A rotação não prolonga a data limite do consentimento.
          ttlDays:
            valor.tipo === 'acesso' && valor.renovacao
              ? Math.max(1, Math.ceil((valor.renovacao.limite - Date.now()) / 86400000))
              : 1,
          ifMatch: etag,
        })
        return !!resultado.etag
      } catch (e) {
        if (e instanceof BlobPreconditionFailedError) return false
        throw e
      }
    },
  }
}
