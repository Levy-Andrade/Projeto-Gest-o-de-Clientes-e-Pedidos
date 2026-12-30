import { Hono } from 'hono'
import { codigoPedidoValido } from '../../compartilhado/regras.js'
import type { Contexto } from '../contexto.js'
import { EMPRESA_LOJA } from '../contexto.js'
import { ErroApi, naoEncontrado } from '../erros.js'
import { pedidos } from '../repositorios/pedidos.js'
import { produtos } from '../repositorios/produtos.js'
import { atualizarConta, cadastrarLoja, clienteDoToken, entrarLoja } from '../servicos/contas.js'
import { calcular, criarPedido, paraLoja, simularPagamento, verPedidoDaLoja } from '../servicos/pedidos.js'
import {
  cadastroLojaSchema, calculoSchema, chaveIdempotenciaSchema, contaSchema, entrarSchema, pedidoLojaSchema, simularSchema, validar,
} from '../validacao.js'
import type { Ambiente, C } from './comum.js'
import { corpo, ok } from './comum.js'

function codigoDaRota(c: C): string {
  const codigo = (c.req.param('codigo') ?? '').toUpperCase()
  if (!codigoPedidoValido(codigo)) throw naoEncontrado('Este pedido')
  return codigo
}

export function rotasLoja(ctx: Contexto) {
  const publico = new Hono<Ambiente>()
    .get('/produtos', async (c) => ok(c, await produtos.vitrine(ctx.banco, EMPRESA_LOJA)))
    .get('/produtos/:slug', async (c) => {
      const produto = await produtos.porSlug(ctx.banco, EMPRESA_LOJA, c.req.param('slug').replaceAll('\u0000', ''))
      if (!produto) throw naoEncontrado('Este produto')
      return ok(c, produto)
    })
    .post('/calcular', async (c) => ok(c, await calcular(ctx, validar(calculoSchema, await corpo(c)))))
    .post('/conta/cadastro', async (c) => ok(c, await cadastrarLoja(ctx, validar(cadastroLojaSchema, await corpo(c)), c.var.ip), 201))
    .post('/conta/entrar', async (c) => ok(c, await entrarLoja(ctx, validar(entrarSchema, await corpo(c)), c.var.ip)))

  const logado = new Hono<Ambiente>()
    .use(async (c, seguir) => {
      c.set('cliente', await clienteDoToken(ctx, c.req.header('authorization')))
      await seguir()
    })
    .get('/conta', (c) => ok(c, c.var.cliente))
    .put('/conta', async (c) => ok(c, await atualizarConta(ctx, c.var.cliente.id, validar(contaSchema, await corpo(c)))))
    .get('/pedidos', async (c) => ok(c, (await pedidos.doCliente(ctx.banco, EMPRESA_LOJA, c.var.cliente.id)).map(paraLoja)))
    .post('/pedidos', async (c) => {
      const chave = chaveIdempotenciaSchema.safeParse(c.req.header('idempotency-key'))
      if (!chave.success) throw new ErroApi(400, chave.error.issues[0]?.message ?? 'Idempotency-Key inválida.')
      const { endereco, ...entrada } = validar(pedidoLojaSchema, await corpo(c))
      const { pedido, repetido } = await criarPedido(ctx, {
        empresaId: EMPRESA_LOJA, clienteId: c.var.cliente.id, origem: 'loja', por: 'Loja', entrada, endereco, observacoes: '', chave: chave.data,
      })
      return ok(c, paraLoja(pedido), repetido ? 200 : 201)
    })
    .get('/pedidos/:codigo', async (c) => ok(c, await verPedidoDaLoja(ctx, c.var.cliente.id, codigoDaRota(c))))
    .post('/pedidos/:codigo/simular-pagamento', async (c) => {
      const { resultado } = validar(simularSchema, await corpo(c))
      return ok(c, await simularPagamento(ctx, c.var.cliente.id, codigoDaRota(c), resultado))
    })

  return new Hono<Ambiente>().route('/', publico).route('/', logado)
}
