interface Caso {
  empresa: string
  fechaMs: number
}

/** Seleciona um caso por entidade, pela proximidade das datas. */
export function cercanas<T extends Caso>(casos: T[], { empresa, fechaMs }: Caso, cantidad: number): T[] {
  const distancia = (c: T) => Math.abs(c.fechaMs - fechaMs)
  const vistas = new Set([empresa])
  return casos
    .toSorted((a, b) => distancia(a) - distancia(b) || (a.empresa < b.empresa ? -1 : 1))
    .filter((c) => !vistas.has(c.empresa) && vistas.add(c.empresa))
    .slice(0, cantidad)
}
