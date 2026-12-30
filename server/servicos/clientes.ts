import type { Cliente, ClienteDetalhe, ResultadoExclusao } from '../../compartilhado/tipos.js'
import type { z } from 'zod'
import type { Contexto } from '../contexto.js'
import { erroNoCampo, naoEncontrado, restricaoUnicaViolada } from '../erros.js'
import { clientes } from '../repositorios/clientes.js'
import { pedidos } from '../repositorios/pedidos.js'
import type { clienteSchema } from '../validacao.js'

type Entrada = z.output<typeof clienteSchema>

async function emailUnico<T>(fazer: () => Promise<T>): Promise<T> {
  try {
    return await fazer()
  } catch (erro) {
    if (restricaoUnicaViolada(erro) !== 'clientes_email_unico') throw erro
    throw erroNoCampo(409, 'email', 'Já existe um cliente com este e-mail.')
  }
}

async function buscar(ctx: Contexto, empresaId: number, id: number): Promise<Cliente> {
  const cliente = await clientes.buscar(ctx.banco, empresaId, id)
  if (!cliente) throw naoEncontrado('Este cliente')
  return cliente
}

export async function verCliente(ctx: Contexto, empresaId: number, id: number): Promise<ClienteDetalhe> {
  return { ...(await buscar(ctx, empresaId, id)), pedidos: await pedidos.doCliente(ctx.banco, empresaId, id) }
}

export async function criarCliente(ctx: Contexto, empresaId: number, d: Entrada): Promise<Cliente> {
  const id = await emailUnico(() =>
    clientes.criar(ctx.banco, empresaId, { ...d, observacoes: d.observacoes ?? '', ativo: d.ativo ?? true }),
  )
  return buscar(ctx, empresaId, id)
}

export async function atualizarCliente(ctx: Contexto, empresaId: number, id: number, d: Entrada): Promise<Cliente> {
  await emailUnico(() =>
    ctx.banco.transacao(async (tx) => {
      if (!(await clientes.travar(tx, empresaId, id))) throw naoEncontrado('Este cliente')
      const atual = (await clientes.buscar(tx, empresaId, id)) as Cliente
      await clientes.atualizar(tx, empresaId, id, {
        ...d, observacoes: d.observacoes ?? atual.observacoes, ativo: d.ativo ?? atual.ativo,
      })
    }),
  )
  return buscar(ctx, empresaId, id)
}

/** Quem já comprou é desativado, para os pedidos continuarem com dono. */
export function excluirCliente(ctx: Contexto, empresaId: number, id: number): Promise<ResultadoExclusao> {
  return ctx.banco.transacao(async (tx) => {
    // A trava impede que um pedido novo entre entre a conferência e a exclusão.
    if (!(await clientes.travar(tx, empresaId, id))) throw naoEncontrado('Este cliente')
    const temPedidos = ((await clientes.buscar(tx, empresaId, id))?.totalPedidos ?? 0) > 0
    if (temPedidos) await clientes.desativar(tx, empresaId, id)
    else await clientes.excluir(tx, empresaId, id)
    return { id, situacao: temPedidos ? 'desativado' : 'excluido' }
  })
}
