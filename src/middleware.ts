import { defineMiddleware, sequence } from 'astro:middleware'
import { LogPedido } from './server/logs.ts'
import { leerCuerpo } from './data/cuerpo.ts'
import { base } from './server/db.ts'
import { lerRegisto } from './server/registo-publico.ts'
import { sessao } from './server/auth.ts'
import { consultaGrok } from './server/grok-oauth.ts'
import { configuracaoGrok } from './server/grok-ponte.ts'
import { emDev } from './server/ambiente.ts'
import { abrirEdicao, segredoEditorial, configuracao, Conflito, Indisponivel } from './server/vercel.ts'

const negar = (status: number, msg: string) =>
  new Response(msg, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Robots-Tag': 'noindex',
    },
  })

const observar = defineMiddleware(async (ctx, next) => {
  // Um rewrite interno (por exemplo para /404) pertence ao mesmo pedido.
  if (
    ctx.isPrerendered ||
    ctx.locals.log ||
    (!import.meta.env.BRECHAS_VERCEL && process.env.BRECHAS_LOGS !== '1')
  )
    return next()
  const log = new LogPedido(ctx.routePattern, ctx.request.method)
  ctx.locals.log = log
  let resposta: Response
  try {
    resposta = await next()
  } catch (erro) {
    if (!import.meta.env.BRECHAS_VERCEL) {
      log.concluir(500)
      throw erro
    }
    // O texto da exceção pode conter dados privados de um formulário ou de uma fonte.
    resposta = negar(500, 'Ocorreu um erro interno. Tenta novamente mais tarde.')
  }
  log.concluir(resposta.status)
  resposta.headers.set('X-Brechas-Pedido', log.id)
  return resposta
})

const processar = defineMiddleware(async (ctx, next) => {
  const { request, url, cookies, locals } = ctx
  const caminho = url.pathname.replace(/\/+$/, '')
  const admin = caminho === '/admin' || caminho.startsWith('/admin/')
  const login = caminho === '/admin/entrar'
  const post = request.method === 'POST'
  const cloud = import.meta.env.BRECHAS_VERCEL ? configuracao(process.env) : null
  locals.dev = !!cloud && emDev(process.env)
  if (locals.dev && !cloud?.persistente) return negar(503, 'A réplica de desenvolvimento está indisponível.')
  locals.demonstracao = !!cloud && !cloud.persistente
  locals.semEdicao = !!cloud && !cloud.editar
  const entradaGrok = caminho === '/mcp/grok' || caminho === '/oauth/token'
  if (
    caminho === '/api/grok-pistas' ||
    (entradaGrok && (!cloud?.editar || locals.dev || !configuracaoGrok(locals, url)))
  )
    return negar(404, 'Recurso indisponível.')
  const consulta = caminho === '/admin/grok-teste'
  if (consulta && (!locals.dev || !cloud?.editar)) return negar(404, 'Recurso indisponível.')
  if (consulta && request.method !== 'GET') return negar(405, 'Método inválido.')
  const consentimento = caminho === '/admin/autorizar-grok'
  if (consentimento && (!cloud?.editar || !configuracaoGrok(locals, url)))
    return negar(404, 'Recurso indisponível.')
  if (caminho === '/mcp' && request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers: { Allow: 'POST, OPTIONS' } })
  if (
    !['GET', 'HEAD'].includes(request.method) &&
    !(
      post &&
      (admin || entradaGrok || caminho === '/api/recolher' || caminho === '/mcp' || caminho === '/api/aviso')
    )
  )
    return negar(405, 'Método inválido.')

  // As ligações antigas mantêm a pesquisa no registo em português.
  if (caminho === '/es' || caminho === '/ca') return ctx.redirect('/' + url.search, 301)

  let edicao: Awaited<ReturnType<typeof abrirEdicao>> | undefined
  try {
    if (admin) {
      if (locals.semEdicao) {
        if (post) return negar(503, 'A edição está desativada neste ambiente.')
        if (!login) return ctx.redirect('/admin/entrar')
      } else {
        const origem = cloud?.origem || process.env.BRECHAS_ORIGIN || url.origin
        const local = !cloud && !process.env.BRECHAS_ORIGIN
        const host = request.headers.get('host')
        if ((host || !cloud) && host !== url.host) return negar(403, 'Endereço inválido.')
        if (local && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
          return negar(403, 'O operador tem de configurar a origem HTTPS do backoffice.')
        if (!local && (!origem.startsWith('https://') || url.origin !== origem))
          return negar(
            403,
            locals.dev
              ? 'Abre o backoffice pelo endereço da branch dev.'
              : 'Abre o backoffice através do endereço principal de produção.',
          )
        const token = cookies.get('bpt_sessao')?.value
        if (post) {
          if (request.headers.get('origin') !== origem) return negar(403, 'Origem inválida.')
          if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded')
            return negar(415, 'Formato de pedido inválido.')
          const corpo = await leerCuerpo(request, login ? 2048 : 110000)
          if (!corpo) return negar(413, 'Pedido demasiado grande.')
          locals.form = new URLSearchParams(new TextDecoder().decode(corpo))
        }
        if (cloud) {
          if ((post && login) || (token && /^[a-f0-9]{64}$/.test(token))) {
            try {
              locals.log?.fase('leitura')
              edicao = await abrirEdicao(segredoEditorial(process.env), locals.log)
            } catch {
              throw new Indisponivel()
            }
            locals.db = edicao.db
          }
        } else locals.db = base()
        locals.log?.fase('acesso')
        const s = locals.db ? sessao(locals.db, token) : undefined
        if (consentimento && !s && request.method === 'GET') return ctx.redirect('/admin/entrar?oauth=1')
        if (consulta && !s) return ctx.redirect('/admin/entrar?teste=1')
        if (!login && !s)
          return post ? negar(401, 'Sessão expirada. Volta a entrar.') : ctx.redirect('/admin/entrar')
        locals.sessao = s
        if (post && !login && (!s || locals.form?.get('csrf') !== s.csrf))
          return negar(403, 'Pedido inválido. Atualiza a página.')
        if (post && !login) locals.log?.editorial(locals.form!.get('acao'))
      }
    } else if (
      /^\/(?:(?:brechas|empresas|instituicoes)(?:\/[^/]+){0,5}|entidades|brecha\/[^/]+|entidade\/[^/]+|estatisticas|sancoes|relatorio\/\d{4}|guias(?:\/[^/]+)?|minhas-empresas|prazos|fornecedores|certificacoes|rss\.xml|sitemap\.xml)$/.test(
        caminho,
      ) ||
      caminho === '/api/pesquisa' ||
      caminho === ''
    ) {
      Object.assign(locals, await lerRegisto(locals))
    }
    locals.log?.fase('aplicacao')
    const resp = await next()
    // A ronda manual já confirmou a imagem que contém a reserva e as alterações.
    // Nunca gravar por cima dela a cópia anterior usada para validar a sessão e o CSRF.
    const recolha = caminho === '/admin' && locals.form?.get('acao') === 'recolher'
    if (post && edicao && !recolha && resp.status < 500) {
      locals.log?.fase('escrita')
      await edicao.confirmar()
      locals.log?.fase('aplicacao')
    }
    resp.headers.set('X-Content-Type-Options', 'nosniff')
    const retornoGrok = consentimento && post && resp.status === 303
    resp.headers.set(
      'Referrer-Policy',
      consulta
        ? 'strict-origin'
        : (admin || caminho === '/avisar') && !retornoGrok
          ? 'same-origin'
          : 'no-referrer',
    )
    resp.headers.set('X-Frame-Options', 'DENY')
    resp.headers.set('Cache-Control', admin ? 'private, no-store' : 'no-store')
    resp.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    if (admin || entradaGrok || caminho === '/oauth/authorize' || locals.demonstracao || locals.dev)
      resp.headers.set('X-Robots-Tag', 'noindex, nofollow')
    if (import.meta.env.PROD) {
      // Alguns navegadores aplicam form-action também ao redirecionamento após o consentimento.
      const retorno = consentimento ? ' https://grok.com/connectors-oauth-exchange-code/' : ''
      resp.headers.set(
        'Content-Security-Policy',
        "default-src 'self'; base-uri 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; form-action 'self'" +
          retorno +
          (consulta && locals.sessao && resp.ok ? ' ' + consultaGrok + '; frame-src ' + consultaGrok : ''),
      )
    }
    return resp
  } catch (e) {
    if (e instanceof Conflito)
      return negar(409, 'Outra alteração foi guardada. Volta a abrir a página antes de tentar novamente.')
    if (e instanceof Indisponivel)
      return negar(503, 'O registo está temporariamente indisponível. Tenta novamente mais tarde.')
    throw e
  } finally {
    edicao?.db.close()
  }
})

export const onRequest = sequence(observar, processar)
