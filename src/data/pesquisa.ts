// O HTML descarregado pode abrir sem rede. Os ficheiros do catálogo são
// dados, mesmo quando contêm texto semelhante a uma etiqueta de script.
export function prepararPesquisa(html: string, prompt: string, data: unknown) {
  const marcador = '<script type="application/json" id="pacote">null</script>'
  if (!html.includes(marcador)) throw Error('Modelo de pesquisa incompatível')
  const pacote = JSON.stringify({ prompt, data }).replaceAll('<', '\\u003c')
  return html.replace(marcador, () => marcador.replace('null', () => pacote))
}
export function fonteHoraria(f: { formato: string; ativa?: boolean }) {
  return f.formato !== 'Manual' && f.ativa !== false
}
