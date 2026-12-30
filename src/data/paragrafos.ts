// Adaptação de brechas.es. Respeitar quebras editoriais e manter as frases inteiras.
const frases = new Intl.Segmenter('pt-PT', { granularity: 'sentence' })

// Sem marcação da redação só realçamos uma frase completa e curta, nunca
// palavras isoladas que possam esconder uma negação ou mudar o sentido.
export function abertura(texto: string): string[] {
  const primeira = frases.segment(texto).containing(0)?.segment.trim()
  return primeira &&
    primeira.length >= 30 &&
    primeira.length <= 145 &&
    primeira.length < texto.trim().length &&
    /[.!?]$/.test(primeira)
    ? [primeira]
    : []
}

export function paragrafos(texto: string): string[] {
  return texto
    .trim()
    .split(/\n\s*\n/)
    .flatMap((bloco) => {
      if (bloco.length <= 280) return [bloco.trim()]
      const partes: string[] = []
      for (const { segment } of frases.segment(bloco)) {
        const anterior = partes.at(-1)
        if (anterior && (anterior + segment).trimEnd().length <= 280) partes[partes.length - 1] += segment
        else partes.push(segment)
      }
      if (partes.length > 1 && partes.at(-1)!.trim().length < 80) {
        const fim = partes.pop()!
        partes[partes.length - 1] += fim
      }
      return partes.map((p) => p.trim())
    })
}

// Os segmentos ímpares são excertos literais. O Astro trata todo o conteúdo como texto.
export function realcar(texto: string, destaques: string[]) {
  const expressoes = destaques
    .filter((s) => s && texto.includes(s))
    .toSorted((a, b) => b.length - a.length)
    .map(RegExp.escape)
  return expressoes.length ? texto.split(new RegExp('(' + expressoes.join('|') + ')', 'u')) : [texto]
}
