export const icons = {
  coima: 'M18 5a8 8 0 1 0 0 14M3 10h11M3 14h10',
  grafico: 'M4 20h17M6 16v-5M12 16V4M18 16V8',
  tema: 'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  filtros: 'M3 7h8m4 0h6M3 17h3m4 0h11M15 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM10 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  candado:
    'M6.5 11h11a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V13a2 2 0 0 1 2-2ZM8 11V7.5a4 4 0 0 1 7.6-1.7',
  cerrar: 'M6 6l12 12M18 6 6 18',
  direita: 'M4 12h16M13 5l7 7-7 7',
  edificio: 'M5 20.5v-15a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v15M14 10h3a2 2 0 0 1 2 2v8.5M3 20.5h18',
  escudo: 'M12 3 3.5 6v5c0 5 4 9 8.5 10 4.5-1 8.5-5 8.5-10V6L12 3Z',
  fora: 'M6 18 18 6M6 6h12v12',
  mais: 'M12 5v14M5 12h14',
  ordem: 'M8 20V4L4 8M16 4v16l4-4',
  pesquisar: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
  pessoa: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z',
  voltar: 'M20 12H4m7-7-7 7 7 7',
}
export type IconName = keyof typeof icons
export const acentos: Partial<Record<IconName, string>> = {
  candado: 'M12 14.5V17',
  edificio: 'M8.2 8h2.6m-2.6 4h2.6m-2.6 4h2.6',
  escudo: 'M8.4 11.8l2.6 2.6 4.6-5',
}
