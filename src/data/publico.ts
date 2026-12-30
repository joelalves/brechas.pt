import { dominioDev, emDev } from '../server/ambiente.ts'
import { camposCoima } from './sancoes.ts'
import { cnpd, cert } from './indicadores.ts'
import { contexto, type Publicacao } from './registro.ts'
export const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
export const origem = (url: URL) =>
  emDev(process.env)
    ? dominioDev(process.env) || url.origin
    : process.env.BRECHAS_ORIGIN ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL
        : url.origin)
export function indicadores() {
  return [cnpd, cert].flatMap((s, i) =>
    s.valores.map((valor, k) => ({
      fonte: i ? 'CNCS · CERT.PT' : 'CNPD',
      medida: s.unidade,
      ano: s.inicio + k,
      valor,
      relatorio: s.fontes[s === cnpd && s.inicio + k >= 2025 ? 1 : 0][1],
    })),
  )
}
export function linhaPublica(f: Publicacao, base: string) {
  return {
    id: f.id,
    entidade: f.entidade,
    titulo: f.titulo,
    setor: f.setor,
    data: f.data,
    ...contexto(f),
    dados: f.dados,
    risco: f.risco,
    certeza: f.certeza,
    estado: f.emInvestigacao ? 'Em investigação' : f.automatica ? 'Por validar' : 'Validada',
    url: base + '/brecha/' + f.id,
    fontes: f.fontes,
    revista: f.automatica ? '' : f.revista || '',
    atribuicao: f.fontes.some((s) => s.startsWith('https://haveibeenpwned.com/'))
      ? 'Adaptado de Have I Been Pwned · CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/'
      : '',
    ...camposCoima(f.sancao),
  }
}
function celula(v: unknown) {
  const s = Array.isArray(v) ? v.join(' | ') : String(v ?? '')
  const segura = /^[\s\u0000-\u001f]*[=+@\-＝＋－＠]|^[\t\r\n]/u.test(s) ? "'" + s : s
  return '"' + segura.replaceAll('"', '""') + '"'
}
export function csv(linhas: Record<string, unknown>[], campos: string[]) {
  const todas = [campos, ...linhas.map((l) => campos.map((k) => l[k]))]
  return '\ufeff' + todas.map((l) => l.map(celula).join(',')).join('\r\n') + '\r\n'
}
