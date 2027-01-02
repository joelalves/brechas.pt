import { visitar, leerVisitas, guardarVisitas } from './data/novedades'
import { atualizarColecao } from './data/colecao'
import { iniciarFiltros } from './filtros'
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
    !form.querySelector('dialog[open]') &&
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
  const painel = document.getElementById('resultados')!
  let pedido: AbortController | undefined
  let timer: number
  function cancelar() {
    clearTimeout(timer)
    pedido?.abort()
    painel.removeAttribute('aria-busy')
  }
  function pesquisar() {
    cancelar()
    const url = new URL('/', location.origin)
    for (const [k, v] of new FormData(form!))
      if (v && !(k === 'vista' && v === 'brechas')) url.searchParams.set(k, String(v))
    timer = window.setTimeout(async () => {
      pedido = new AbortController()
      const { signal } = pedido
      painel.setAttribute('aria-busy', 'true')
      try {
        const resp = await fetch('/api/pesquisa' + url.search, {
          signal,
          credentials: 'omit',
          mode: 'same-origin',
          redirect: 'error',
        })
        if (!resp.ok) throw Error()
        const doc = new DOMParser().parseFromString(await resp.text(), 'text/html')
        if (signal.aborted) return
        const vistas = doc.getElementById('vistas')
        const resultados = doc.getElementById('resultados')
        if (!vistas || !resultados) throw Error()
        // Manter apenas a parte visível da lista para o rodapé não saltar para o ecrã.
        if (matchMedia('(max-width: 985px)').matches) {
          const { height, top } = painel.getBoundingClientRect()
          const visivel = Math.max(0, raiz.clientHeight - Math.max(0, top))
          painel.style.setProperty('--altura-visivel', Math.ceil(Math.min(height, visivel)) + 'px')
        }
        document.getElementById('vistas')!.replaceWith(vistas)
        painel.replaceChildren(...resultados.childNodes)
        atualizarColecao(JSON.parse(vistas.dataset.colecao!))
        history.replaceState(null, '', url)
        novidades()
      } catch {
        if (!signal.aborted) form!.submit()
      } finally {
        if (!signal.aborted) painel.removeAttribute('aria-busy')
      }
    }, 220)
  }
  iniciarFiltros(form, pesquisar, cancelar)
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
if (tema && 'serviceWorker' in navigator && location.protocol === 'https:')
  navigator.serviceWorker.register('/sw.js').catch(() => {})

// O navegador abre a vista no próprio serviço de teste, sem copiar as pistas para o portal.
const consulta = document.querySelector<HTMLFormElement>('form#consultar-teste')
if (consulta) {
  consulta.requestSubmit()
  consulta.hidden = true
}
