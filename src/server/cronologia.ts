import { contexto, type Ficha } from '../data/registro.ts'
import { textoCoima } from '../data/sancoes.ts'
import { antecedentes } from './decisoes.ts'

// Apenas informação já presente na ficha pública. A edição interna e as datas
// das rondas de recolha não constituem acontecimentos do incidente.
export function cronologia(f: Ficha) {
  const { incidente, detecao } = contexto(f)
  const historico = f.sancao && !f.emInvestigacao ? antecedentes(f.sancao) : []
  // Se uma fonte documenta um seguimento posterior, privilegiar as restantes
  // para as datas iniciais. Algumas fichas têm apenas uma fonte retrospetiva.
  const posteriores = new Set(historico.filter(([dia]) => dia > f.data).map(([, , url]) => url))
  if (f.sancao && f.sancao.data > f.data) posteriores.add(f.sancao.fonte)
  for (const m of f.marcos ?? []) if (m.dia > f.data) posteriores.add(m.fonte)
  const iniciais = f.fontes.filter((url) => !posteriores.has(url))
  const eventos: { dia: string; texto: string; fontes: string[]; editorial: boolean }[] = []
  const incluir = (
    dia: string,
    texto: string,
    fontes = iniciais.length ? iniciais : f.fontes,
    editorial = false,
  ) => {
    if (dia && fontes.length) eventos.push({ dia, texto, fontes, editorial })
  }
  if (!f.emInvestigacao) {
    incluir(incidente, 'Data do incidente.')
    incluir(detecao, 'Deteção do incidente.')
  }
  const catalogo = f.fontes.find((url) => url.startsWith('https://haveibeenpwned.com/Breach/'))
  if (f.emInvestigacao) incluir(f.data, 'Divulgação da alegação, ainda por confirmar.')
  else if (catalogo) incluir(f.data, 'Entrada no catálogo Have I Been Pwned.', [catalogo])
  else incluir(f.data, 'Divulgação pública do caso.')
  for (const m of f.marcos ?? []) incluir(m.dia, m.texto, [m.fonte], true)
  if (f.sancao && !f.emInvestigacao) {
    for (const [dia, texto, url] of historico) incluir(dia, texto, [url])
    incluir(f.sancao.data, 'Decisão divulgada · ' + f.sancao.autoridade + ' · ' + textoCoima(f.sancao), [
      f.sancao.fonte,
    ])
  }
  return [...Map.groupBy(eventos, (m) => m.dia)].sort(([a], [b]) => b.localeCompare(a))
}
