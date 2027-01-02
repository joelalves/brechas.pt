const favoritos = 'bpt.entidades'
const botoes = document.querySelectorAll<HTMLButtonElement>('[data-guardar]')
function lerGuardadas() {
  const valores = JSON.parse(localStorage.getItem(favoritos) || '[]')
  if (!Array.isArray(valores) || !valores.every((v) => typeof v === 'string')) throw Error()
  return new Set<string>(valores)
}
let guardadas = new Set<string>()
try {
  guardadas = lerGuardadas()
} catch {
  // Não substituir a lista se o navegador impedir a leitura.
  for (const btn of botoes) {
    btn.hidden = false
    btn.disabled = true
    btn.textContent = 'Lista indisponível neste navegador'
  }
}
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
    if (btn.disabled) continue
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
    const remover = guardadas.has(id)
    const aviso = btn.parentElement!.querySelector<HTMLElement>('[data-estado-lista]')
    try {
      const nova = lerGuardadas()
      if (remover) nova.delete(id)
      else nova.add(id)
      localStorage.setItem(favoritos, JSON.stringify([...nova]))
      guardadas = nova
    } catch {
      const erro = aviso ?? document.createElement('span')
      erro.dataset.estadoLista = ''
      erro.setAttribute('role', 'status')
      erro.className = 'fine'
      if (!aviso) btn.after(erro)
      erro.textContent = remover
        ? 'Não foi possível remover a entidade da lista neste navegador.'
        : 'Não foi possível guardar a entidade neste navegador.'
      return
    }
    aviso?.remove()
    atualizar()
  }

export {}
