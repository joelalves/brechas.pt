/** Impede que credenciais no URL se confundam com o domínio da fonte. */
export function enlaceWeb(url: string) {
  const { protocol, username, password } = new URL(url)
  if (!/^https:$/.test(protocol) || username || password) throw Error('Ligação inválida: ' + url)
}
