import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import type { Banco } from './banco/tipos.js'
import type { Config } from './config.js'
import type { Contexto } from './contexto.js'
import { ErroApi, naoEncontrado } from './erros.js'
import { demonstracao } from './pagamentos/demonstracao.js'
import { criarMercadoPago } from './pagamentos/mercadopago.js'
import type { ProvedorPagamento } from './pagamentos/provedor.js'
import type { Ambiente } from './rotas/comum.js'
import { ok } from './rotas/comum.js'
import { rotasLoja } from './rotas/loja.js'
import { rotasPainel } from './rotas/painel.js'
import { criarTokens } from './seguranca/tokens.js'
import { aplicarAviso } from './servicos/pedidos.js'

export interface OpcoesApp {
  banco: Banco
  config: Config
  /** Endereço de quem chamou, quando não há proxy confiável na frente. */
  ipDaConexao?: (ambiente: unknown) => string | undefined
  /** Trocáveis nos testes. */
  provedor?: ProvedorPagamento
  agora?: () => Date
}

export function criarApp({ banco, config, ipDaConexao, provedor, agora = () => new Date() }: OpcoesApp) {
  const ctx: Contexto = {
    banco,
    tokens: criarTokens(config.jwtSegredo),
    provedor: provedor ?? (config.mercadoPago ? criarMercadoPago(config.mercadoPago) : demonstracao),
    agora,
  }
  const app = new Hono<Ambiente>().basePath('/api')

  app.use(
    secureHeaders({
      // A API só devolve JSON: nenhuma página dela pode carregar nada nem ser embutida.
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      xFrameOptions: 'DENY',
      // Os sites ficam em outros domínios e leem as respostas; quem controla é o CORS.
      crossOriginResourcePolicy: 'cross-origin',
    }),
  )
  app.use(
    cors({
      origin: (origem) => (config.origensPermitidas.includes(origem) ? origem : null),
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
      maxAge: 600,
    }),
  )
  app.use(
    bodyLimit({
      maxSize: 100 * 1024,
      onError: () => {
        throw new ErroApi(413, 'Os dados enviados passam do limite de 100 KB.')
      },
    }),
  )
  app.use(async (c, seguir) => {
    const doProxy = config.confiarProxy ? c.req.header('x-real-ip') : undefined
    c.set('ip', doProxy ?? ipDaConexao?.(c.env) ?? 'desconhecido')
    await seguir()
    c.header('Cache-Control', 'no-store')
  })

  app.get('/saude', async (c) => {
    try {
      await banco.consultar('SELECT 1 FROM empresas LIMIT 1')
    } catch (erro) {
      console.error('[saude]', erro instanceof Error ? erro.message : erro)
      throw new ErroApi(503, 'O banco de dados não respondeu ou ainda não foi preparado.')
    }
    return ok(c, { situacao: 'no ar', pagamento: ctx.provedor.nome })
  })

  app.post('/pagamentos/aviso', async (c) => {
    if (ctx.provedor.tipo !== 'externo') throw naoEncontrado('Este endereço')
    const aviso = await ctx.provedor.lerAviso({ url: new URL(c.req.url), cabecalhos: c.req.raw.headers })
    if (aviso) await aplicarAviso(ctx, aviso)
    return ok(c, { recebido: true })
  })

  const painel = rotasPainel(ctx)
  app.route('/loja', rotasLoja(ctx))
  app.route('/', painel.publico)
  app.route('/', painel.logado)

  app.notFound((c) => c.json({ sucesso: false, mensagem: 'Este endereço não existe na API.', erros: [] }, 404))
  app.onError((erro, c) => {
    if (erro instanceof ErroApi) {
      if (erro.status === 429) c.header('Retry-After', '900')
      return c.json({ sucesso: false, mensagem: erro.message, erros: erro.erros }, erro.status)
    }
    // O detalhe fica só no registro do servidor.
    console.error('[erro]', c.req.method, c.req.path, erro)
    return c.json({ sucesso: false, mensagem: 'Algo deu errado do nosso lado. Tente de novo em instantes.', erros: [] }, 500)
  })
  return app
}
