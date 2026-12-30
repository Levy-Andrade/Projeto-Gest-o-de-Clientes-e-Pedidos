import type { MiddlewareHandler } from 'hono'
import { Hono } from 'hono'
import type { Contexto } from '../contexto.js'
import { ErroApi } from '../erros.js'
import { clientes } from '../repositorios/clientes.js'
import { contas } from '../repositorios/contas.js'
import { pedidos } from '../repositorios/pedidos.js'
import { produtos } from '../repositorios/produtos.js'
import { resumoDoPainel } from '../repositorios/resumo.js'
import { atualizarCliente, criarCliente, excluirCliente, verCliente } from '../servicos/clientes.js'
import { cadastrarPainel, entrarPainel, euPainel } from '../servicos/contas.js'
import { criarPedido, mudarStatus, verPedido } from '../servicos/pedidos.js'
import { atualizarProduto, criarProduto, definirEstoque, excluirProduto, verProduto } from '../servicos/produtos.js'
import {
  cadastroPainelSchema, chaveIdempotenciaSchema, clienteSchema, empresaSchema, entrarSchema, estoqueSchema, listaClientesSchema,
  listaPedidosSchema, listaProdutosSchema, pedidoPainelSchema, produtoSchema, resumoSchema, statusSchema, validar,
} from '../validacao.js'
import type { Ambiente } from './comum.js'
import { corpo, idDaRota, ok } from './comum.js'

const soAdministrador: MiddlewareHandler<Ambiente> = async (c, seguir) => {
  if (c.var.usuario.perfil !== 'Administrador') throw new ErroApi(403, 'Só um administrador pode fazer isso.')
  await seguir()
}

export function rotasPainel(ctx: Contexto) {
  const publico = new Hono<Ambiente>()
    .post('/auth/entrar', async (c) => ok(c, await entrarPainel(ctx, validar(entrarSchema, await corpo(c)), c.var.ip)))
    .post('/auth/cadastro', async (c) => ok(c, await cadastrarPainel(ctx, validar(cadastroPainelSchema, await corpo(c)), c.var.ip), 201))

  // A empresa vem sempre do usuário lido no banco, nunca de algo enviado na requisição.
  const logado = new Hono<Ambiente>()
    .use(async (c, seguir) => {
      const usuario = await contas.usuario(ctx.banco, await ctx.tokens.conferir('painel', c.req.header('authorization')))
      if (!usuario) throw new ErroApi(401, 'Sua sessão terminou. Entre de novo.')
      c.set('usuario', usuario)
      await seguir()
    })
    .get('/auth/eu', async (c) => ok(c, await euPainel(ctx, c.var.usuario)))
    .put('/empresa', soAdministrador, async (c) =>
      ok(c, await contas.atualizarEmpresa(ctx.banco, c.var.usuario.empresaId, validar(empresaSchema, await corpo(c)))),
    )
    .get('/equipe', async (c) => ok(c, await contas.equipe(ctx.banco, c.var.usuario.empresaId)))

    .get('/clientes', async (c) => ok(c, await clientes.listar(ctx.banco, c.var.usuario.empresaId, validar(listaClientesSchema, c.req.query()))))
    .get('/clientes/:id', async (c) => ok(c, await verCliente(ctx, c.var.usuario.empresaId, idDaRota(c, 'Este cliente'))))
    .post('/clientes', async (c) => ok(c, await criarCliente(ctx, c.var.usuario.empresaId, validar(clienteSchema, await corpo(c))), 201))
    .put('/clientes/:id', async (c) =>
      ok(c, await atualizarCliente(ctx, c.var.usuario.empresaId, idDaRota(c, 'Este cliente'), validar(clienteSchema, await corpo(c)))),
    )
    .delete('/clientes/:id', soAdministrador, async (c) =>
      ok(c, await excluirCliente(ctx, c.var.usuario.empresaId, idDaRota(c, 'Este cliente'))),
    )

    .get('/produtos', async (c) => ok(c, await produtos.listar(ctx.banco, c.var.usuario.empresaId, validar(listaProdutosSchema, c.req.query()))))
    .get('/produtos/:id', async (c) => ok(c, await verProduto(ctx, c.var.usuario.empresaId, idDaRota(c, 'Este produto'))))
    .post('/produtos', async (c) => ok(c, await criarProduto(ctx, c.var.usuario.empresaId, validar(produtoSchema, await corpo(c))), 201))
    .patch('/produtos/estoque', async (c) => {
      const { sku, estoque } = validar(estoqueSchema, await corpo(c))
      return ok(c, await definirEstoque(ctx, c.var.usuario.empresaId, sku, estoque))
    })
    .put('/produtos/:id', async (c) =>
      ok(c, await atualizarProduto(ctx, c.var.usuario.empresaId, idDaRota(c, 'Este produto'), validar(produtoSchema, await corpo(c)))),
    )
    .delete('/produtos/:id', soAdministrador, async (c) =>
      ok(c, await excluirProduto(ctx, c.var.usuario.empresaId, idDaRota(c, 'Este produto'))),
    )

    .get('/pedidos', async (c) => ok(c, await pedidos.listar(ctx.banco, c.var.usuario.empresaId, validar(listaPedidosSchema, c.req.query()))))
    .get('/pedidos/:id', async (c) => ok(c, await verPedido(ctx, c.var.usuario.empresaId, idDaRota(c, 'Este pedido'))))
    .post('/pedidos', async (c) => {
      const cabecalho = c.req.header('idempotency-key')
      const chave = cabecalho === undefined ? null : chaveIdempotenciaSchema.safeParse(cabecalho)
      if (chave && !chave.success) throw new ErroApi(400, chave.error.issues[0]?.message ?? 'Idempotency-Key inválida.')
      const { clienteId, observacoes, ...entrada } = validar(pedidoPainelSchema, await corpo(c))
      const { pedido, repetido } = await criarPedido(ctx, {
        empresaId: c.var.usuario.empresaId, clienteId, origem: 'painel', por: c.var.usuario.nome, entrada, endereco: null,
        observacoes: observacoes ?? '', chave: chave?.data ?? null,
      })
      return ok(c, pedido, repetido ? 200 : 201)
    })
    .patch('/pedidos/:id/status', async (c) => {
      const { status } = validar(statusSchema, await corpo(c))
      return ok(c, await mudarStatus(ctx, c.var.usuario.empresaId, idDaRota(c, 'Este pedido'), status, c.var.usuario.nome))
    })

    .get('/painel/resumo', async (c) => {
      const { dias } = validar(resumoSchema, c.req.query())
      return ok(c, await resumoDoPainel(ctx.banco, c.var.usuario.empresaId, dias, ctx.agora()))
    })

  return { publico, logado }
}
