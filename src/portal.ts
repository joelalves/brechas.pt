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
    timer = window.setTimeout(async () => {
      pedido = new AbortController()
      const { signal } = pedido
      painel.setAttribute('aria-busy', 'true')
      const url = new URL('/', location.origin)
      for (const [k, v] of new FormData(form!))
        if (v && !(k === 'vista' && v === 'brechas')) url.searchParams.set(k, String(v))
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
        history.replaceState(null, '', url)
        novidades()
      } catch {
        if (!signal.aborted) form!.submit()
      } finally {
        if (!signal.aborted) painel.removeAttribute('aria-busy')
      }
    }, 220)
  }
  form.addEventListener('input', pesquisar)
  form.addEventListener('submit', cancelar)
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
// As fichas no template não carregam logótipos nem entram na página até serem selecionadas.
const modelo = document.querySelector<HTMLTemplateElement>('#casos-disponiveis')?.content
const casos = modelo ? [...modelo.querySelectorAll<HTMLElement>('[data-caso]')] : []
const selecao = document.getElementById('casos-guardados')
const niveis = new Map(
  [...(modelo?.querySelectorAll<HTMLTemplateElement>('template[data-nivel]') ?? [])].map((t) => [
    t.dataset.nivel,
    t.content,
  ]),
)
function atualizar() {
  for (const btn of botoes) {
    const marca = guardadas.has(btn.dataset.guardar!)
    btn.hidden = false
    btn.setAttribute('aria-pressed', String(marca))
    btn.textContent = marca ? 'Remover da lista' : '+ Guardar entidade'
  }
  const resumo = document.getElementById('acompanhamento')
  if (!resumo || !selecao) return
  const visiveis = casos.filter((caso) => guardadas.has(caso.dataset.caso!))
  const dados = new Map<string, Set<string>>()
  const n = visiveis.length
  let riscos = 0
  for (const caso of visiveis) {
    const nivel = niveis.get(caso.dataset.risco)
    if (nivel && !caso.querySelector('.risk')) caso.append(nivel.cloneNode(true))
    if (['Muito alto', 'Alto'].includes(caso.dataset.risco!)) riscos++
    for (const valor of JSON.parse(caso.dataset.dados!)) {
      const grupo = dados.get(valor) ?? new Set<string>()
      grupo.add(caso.dataset.caso!)
      dados.set(valor, grupo)
    }
  }
  selecao.replaceChildren(...visiveis)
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
