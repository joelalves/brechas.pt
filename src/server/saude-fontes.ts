import type { Resultado } from './fontes.ts'
import { fonteConsultada } from './ligacoes.ts'
import type { Relatorio } from './recolha.ts'

// Mesmo índice da lista de fontes da ronda. Só números, sem texto nem URL do artigo.
export type MedicaoFonte = [pedidos: number, falhas: number, duracaoMs: number]
export function medirFontes(resultados: Resultado[]): MedicaoFonte[] {
  return resultados.filter(fonteConsultada).map((r) => {
    const m: MedicaoFonte = [0, 0, 0]
    for (const l of r.movimentos ?? []) {
      if (!('operacao' in l)) continue
      m[0]++
      if (l.estado === 'falha') m[1]++
      m[2] += l.duracao_ms
    }
    return m
  })
}

// A taxa e a duração são ponderadas pelo número de pedidos efetivos.
// Uma resposta 304 é válida. Cache local e adiamentos não entram na amostra.
export function saudeFontes(rondas: Relatorio[], modo: 'dominios' | 'fontes') {
  const totais = new Map<string, { pedidos: number; falhas: number; duracao: number }>()
  function contar(nome: string, pedidos: number, falhas: number, duracao: number) {
    if (!pedidos) return
    const t = totais.get(nome) ?? { pedidos: 0, falhas: 0, duracao: 0 }
    t.pedidos += pedidos
    t.falhas += falhas
    t.duracao += duracao
    totais.set(nome, t)
  }
  for (const r of rondas) {
    if (modo === 'dominios') {
      for (const d of r.dominios ?? []) contar(d.dominio, d.pedidos, d.falhas, d.duracao_ms)
    } else {
      for (const [i, f] of r.fontes.entries()) {
        const m = r.medicoes?.[i]
        if (m) contar(f.id ? f.id + ' · ' + f.nome : f.nome, ...m)
      }
    }
  }
  return [...totais]
    .map(([nome, t]) => ({
      nome,
      pedidos: t.pedidos,
      falhas: t.falhas,
      sucesso: 1 - t.falhas / t.pedidos,
      media: Math.round(t.duracao / t.pedidos),
    }))
    .sort((a, b) => a.sucesso - b.sucesso || b.media - a.media || a.nome.localeCompare(b.nome, 'pt'))
}
