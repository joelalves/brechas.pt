import { visitar, leerVisitas, guardarVisitas } from './data/novedades'
const tema = document.querySelector<HTMLButtonElement>('.tema')
const raiz = document.documentElement
function rotulo() {
  tema?.setAttribute(
    'aria-label',
    raiz.dataset.tema === 'escuro' ? 'Ativar tema claro' : 'Ativar tema escuro',
  )
}
if (tema) {
  tema.hidden = false
  rotulo()
  tema.onclick = () => {
    raiz.dataset.tema = raiz.dataset.tema === 'escuro' ? 'claro' : 'escuro'
    rotulo()
    try {
      localStorage.setItem('bpt.tema', raiz.dataset.tema)
    } catch {}
  }
}
const menu = document.querySelector<HTMLDetailsElement>('.mais')!
document.addEventListener('click', (e) => {
  if (!menu.contains(e.target as Node)) menu.open = false
})
const form = document.querySelector<HTMLFormElement>('#pesquisa')
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.open) {
    menu.open = false
    menu.querySelector('summary')?.focus()
  }
  if (
    form &&
    e.key === '/' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !(e.target as Element).matches('input,textarea,select,[contenteditable]')
  ) {
    e.preventDefault()
    form.querySelector<HTMLInputElement>('input[type=search]')?.focus()
  }
})
if (form) {
  const visita = visitar(leerVisitas(), Date.now())
  guardarVisitas(visita)
  const novidades = () =>
    document.querySelectorAll<HTMLElement>('[data-publicada]').forEach((line) => {
      const novo = line.querySelector<HTMLElement>('.novo')
      if (novo && Date.parse(line.dataset.publicada!) > visita.anterior) novo.hidden = false
    })
  novidades()
  let pedido: AbortController | undefined
  let timer: number
  function pesquisar() {
    clearTimeout(timer)
    pedido?.abort()
    timer = window.setTimeout(async () => {
      pedido = new AbortController()
      const { signal } = pedido
      const url = new URL('/', location.origin)
      for (const [k, v] of new FormData(form!))
        if (v && !(k === 'vista' && v === 'brechas')) url.searchParams.set(k, String(v))
      try {
        const resp = await fetch(url, { signal, credentials: 'omit' })
        if (!resp.ok) throw Error()
        const doc = new DOMParser().parseFromString(await resp.text(), 'text/html')
        if (signal.aborted) return
        for (const id of ['vistas', 'resultados']) {
          const novo = doc.getElementById(id)
          if (!novo) throw Error()
          document.getElementById(id)?.replaceWith(novo)
        }
        history.replaceState(null, '', url)
        novidades()
      } catch {
        if (!signal.aborted) form!.submit()
      }
    }, 220)
  }
  form.addEventListener('input', pesquisar)
  form.addEventListener('submit', () => {
    clearTimeout(timer)
    pedido?.abort()
  })
}
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-copiar]')) {
  if (!navigator.clipboard) continue
  btn.hidden = false
  btn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(document.getElementById(btn.dataset.copiar!)!.textContent!.trim())
      btn.textContent = 'Copiado'
    } catch {
      btn.textContent = 'Seleciona o texto e copia-o manualmente'
    }
  }
}
const favoritos = 'bpt.entidades'
const botoes = document.querySelectorAll<HTMLButtonElement>('[data-guardar]')
let guardadas = new Set<string>()
try {
  const valores = JSON.parse(localStorage.getItem(favoritos) || '[]')
  if (Array.isArray(valores)) guardadas = new Set(valores.filter((v) => typeof v === 'string'))
} catch {}
function atualizar() {
  for (const btn of botoes) {
    const marca = guardadas.has(btn.dataset.guardar!)
    btn.hidden = false
    btn.setAttribute('aria-pressed', String(marca))
    btn.textContent = marca ? 'Remover da lista' : '+ Guardar entidade'
  }
  const resumo = document.getElementById('acompanhamento')
  if (!resumo) return
  const dados = new Map<string, Set<string>>()
  let n = 0,
    riscos = 0
  for (const caso of document.querySelectorAll<HTMLElement>('[data-caso]')) {
    caso.hidden = !guardadas.has(caso.dataset.caso!)
    if (caso.hidden) continue
    n++
    if (['Muito alto', 'Alto'].includes(caso.dataset.risco!)) riscos++
    for (const valor of JSON.parse(caso.dataset.dados!)) {
      const grupo = dados.get(valor) ?? new Set<string>()
      grupo.add(caso.dataset.caso!)
      dados.set(valor, grupo)
    }
  }
  const repetidos = [...dados].filter(([d, g]) => g.size > 1 && d !== 'Dados por especificar').map(([d]) => d)
  resumo.textContent = n
    ? n +
      (n === 1 ? ' registo na seleção, ' : ' registos na seleção, ') +
      riscos +
      ' de risco alto ou muito alto. ' +
      (repetidos.length ? 'Dados referidos por várias entidades — ' + repetidos.join(', ') + '.' : '')
    : 'Seleciona uma ou mais entidades para consultar os respetivos casos.'
}
atualizar()
for (const btn of botoes)
  btn.onclick = () => {
    const id = btn.dataset.guardar!
    if (guardadas.has(id)) guardadas.delete(id)
    else guardadas.add(id)
    atualizar()
    try {
      localStorage.setItem(favoritos, JSON.stringify([...guardadas]))
    } catch {
      btn.textContent += ' · só nesta página'
    }
  }
if (tema && 'serviceWorker' in navigator && location.protocol === 'https:')
  navigator.serviceWorker.register('/sw.js').catch(() => {})
