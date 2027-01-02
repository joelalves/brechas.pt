// O formulário continua utilizável sem JavaScript. No telemóvel o diálogo
// nativo isola o foco e o botão Aplicar confirma os filtros em conjunto.
export function iniciarFiltros(form: HTMLFormElement, pesquisar: () => void, cancelar: () => void) {
  const detalhes = form.querySelector<HTMLDetailsElement>('.mais-filtros')!
  const abrir = detalhes.querySelector('summary')!
  const opcoes = detalhes.querySelector<HTMLElement>('.opcoes')!
  const modal = form.querySelector<HTMLDialogElement>('#filtros-movel')!
  const movel = matchMedia('(max-width: 760px)')
  const campos = [...opcoes.querySelectorAll('select, input')] as (HTMLSelectElement | HTMLInputElement)[]
  let anteriores: FormData
  function contar() {
    const n = campos.filter((c) => (c instanceof HTMLSelectElement ? c.value : c.checked)).length
    if (n) abrir.dataset.ativos = String(n)
    else delete abrir.dataset.ativos
  }
  function fechar(aplicar: boolean) {
    if (!aplicar) {
      for (const campo of campos) {
        if (campo instanceof HTMLSelectElement) campo.value = String(anteriores.get(campo.name) || '')
        else campo.checked = anteriores.has(campo.name)
      }
    }
    detalhes.append(opcoes)
    modal.close()
    abrir.focus({ preventScroll: true })
    if (aplicar) {
      contar()
      pesquisar()
    }
  }
  if (typeof modal.showModal === 'function') {
    if (movel.matches) detalhes.open = false
    movel.addEventListener('change', () => {
      if (modal.open) fechar(false)
      if (movel.matches) detalhes.open = false
    })
    abrir.addEventListener('click', (evento) => {
      if (!movel.matches) return
      evento.preventDefault()
      anteriores = new FormData(form)
      modal.append(opcoes)
      modal.showModal()
    })
    modal.querySelector('button')!.onclick = () => fechar(false)
    modal.addEventListener('cancel', (evento) => {
      evento.preventDefault()
      fechar(false)
    })
    modal.addEventListener('keydown', (evento) => {
      if (evento.key !== 'Tab') return
      const primeiro = modal.querySelector('button')!
      const ultimo = opcoes.querySelector('button')!
      if (evento.shiftKey ? evento.target !== primeiro : evento.target !== ultimo) return
      evento.preventDefault()
      if (evento.shiftKey) ultimo.focus()
      else primeiro.focus()
    })
  }
  contar()
  form.addEventListener('input', () => {
    if (modal.open) return
    contar()
    pesquisar()
  })
  form.addEventListener('submit', (evento) => {
    if (!modal.open) return cancelar()
    evento.preventDefault()
    fechar(true)
  })
}
