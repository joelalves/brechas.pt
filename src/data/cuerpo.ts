/** Aplica o limite mesmo sem Content-Length e com o corpo fragmentado. */
export async function leerCuerpo(mensaje: Request | Response, limite: number) {
  const lector = mensaje.body?.getReader()
  if (!lector) return new Uint8Array()
  try {
    // Nos pedidos com vários blocos, o buffer cresce até ao limite.
    const primero = await lector.read()
    if (primero.done) return new Uint8Array()
    let total = primero.value.byteLength
    let bytes: Uint8Array<ArrayBuffer> | undefined
    while (total <= limite) {
      const { done, value } = await lector.read()
      if (done) {
        if (bytes) return bytes.subarray(0, total)
        return primero.value.buffer instanceof ArrayBuffer
          ? new Uint8Array(primero.value.buffer, primero.value.byteOffset, total)
          : primero.value.slice()
      }
      if (total + value.byteLength > limite) break
      if (!bytes || bytes.byteLength < total + value.byteLength) {
        const capacidad = Math.max(4096, total * 2, total + value.byteLength)
        const nuevo = new Uint8Array(Math.min(limite, capacidad))
        nuevo.set(bytes ?? primero.value)
        bytes = nuevo
      }
      bytes.set(value, total)
      total += value.byteLength
    }
    await lector.cancel()
    return null
  } finally {
    lector.releaseLock()
  }
}
