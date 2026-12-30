// Limite da aplicação para uma imagem SQLite privada, em bytes.
export const LIMITE_BLOB = 8 * 1024 * 1024

const limiares = [
  [95, 'critico_95'],
  [85, 'preparar_migracao_85'],
  [75, 'analisar_75'],
  [60, 'aviso_60'],
] as const

export function capacidadeBlob(tamanho: number) {
  // Arredondar para baixo evita antecipar avisos junto a cada limiar.
  const ocupacao_pct = Math.floor((tamanho * 10000) / LIMITE_BLOB) / 100
  const alerta =
    tamanho > LIMITE_BLOB ? 'limite_excedido' : limiares.find(([minimo]) => ocupacao_pct >= minimo)?.[1]
  return { limite_bytes: LIMITE_BLOB, ocupacao_pct, alerta } as const
}
