/** Cuándo se ha visitado la portada, en milisegundos. Solo se guarda en el navegador. */
const clave = 'novedades'
/** Recargar la página, o volver a ella antes de una hora, es la misma visita. */
const pausa = 60 * 60 * 1000

export interface Visitas {
  /** La visita anterior: son nuevas las brechas añadidas después. */
  anterior: number
  ultima: number
}

/** En la primera visita no hay ninguna nueva. */
export function visitar(previas: Visitas | undefined, ahora: number): Visitas {
  if (!previas) return { anterior: ahora, ultima: ahora }
  return { anterior: ahora - previas.ultima > pausa ? previas.ultima : previas.anterior, ultima: ahora }
}

export function leerVisitas(): Visitas | undefined {
  try {
    const visitas = JSON.parse(localStorage.getItem(clave) ?? 'null')
    if (Number.isFinite(visitas?.anterior) && Number.isFinite(visitas.ultima)) return visitas
  } catch {
    return
  }
}

export function guardarVisitas(visitas: Visitas) {
  try {
    localStorage.setItem(clave, JSON.stringify(visitas))
  } catch {
    // Sin almacenamiento, cada visita es la primera.
  }
}
