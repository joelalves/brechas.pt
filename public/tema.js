try {
  const tema = localStorage.getItem('bpt.tema')
  if (tema === 'escuro' || (!tema && window.matchMedia('(prefers-color-scheme: dark)').matches))
    document.documentElement.dataset.tema = 'escuro'
} catch {
  /* Usa o tema claro se o armazenamento estiver bloqueado. */
}
