// Web Crypto. Chave de conteúdo nova para cada comunicação, protegida pela chave pública da redação.
const codificar = (v: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(v)))
const binario = (v: string) => Uint8Array.from(atob(v), (c) => c.charCodeAt(0))
const rsa = { name: 'RSA-OAEP', hash: 'SHA-256' }
export async function gerar() {
  const par = await crypto.subtle.generateKey(
    { ...rsa, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ['encrypt', 'decrypt'],
  )
  return {
    publica: codificar(await crypto.subtle.exportKey('spki', par.publicKey)),
    privada: codificar(await crypto.subtle.exportKey('pkcs8', par.privateKey)),
  }
}
export async function cifrar(publica: string, mensagem: string) {
  const key = await crypto.subtle.importKey('spki', binario(publica), rsa, false, ['encrypt'])
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const texto = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(mensagem))
  const chave = await crypto.subtle.encrypt(rsa, key, await crypto.subtle.exportKey('raw', aes))
  return { texto: codificar(texto), chave: codificar(chave), iv: codificar(iv.buffer) }
}
export async function ler(privada: string, pacote: { iv: string; texto: string; chave: string }) {
  const key = await crypto.subtle.importKey('pkcs8', binario(privada), rsa, false, ['decrypt'])
  const material = await crypto.subtle.decrypt(rsa, key, binario(pacote.chave))
  const aes = await crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['decrypt'])
  const dados = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: binario(pacote.iv) },
    aes,
    binario(pacote.texto),
  )
  return new TextDecoder().decode(dados)
}
