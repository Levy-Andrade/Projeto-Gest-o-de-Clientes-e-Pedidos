import { createHash } from 'node:crypto'
import {
  calcularCentavos,
  cupomValido,
  gerarCodigoPedido,
  paraReais,
  podeCancelar,
  podeMudarStatus,
  situacaoAposStatus,
  ROTULO_STATUS,
} from '../../compartilhado/regras.js'
import type { Calculo, Cliente, Endereco, ErroDeCampo, OrigemPedido, Pedido, StatusPedido } from '../../compartilhado/tipos.js'
import type { Consulta } from '../banco/tipos.js'
import type { Contexto } from '../contexto.js'
import { EMPRESA_LOJA } from '../contexto.js'
import { ErroApi, erroNoCampo, naoEncontrado } from '../erros.js'
import type { AvisoPagamento } from '../pagamentos/provedor.js'
import { clientes } from '../repositorios/clientes.js'
import type { NovoItem, PedidoTravado } from '../repositorios/pedidos.js'
import { pedidos } from '../repositorios/pedidos.js'
import type { VariacaoVenda } from '../repositorios/produtos.js'
import { produtos } from '../repositorios/produtos.js'
import type { CalculoValidado } from '../validacao.js'

export async function calcular(ctx: Contexto, d: CalculoValidado): Promise<Calculo> {
  const achados = await produtos.aVenda(ctx.banco, EMPRESA_LOJA, d.itens.map((i) => i.sku), false)
  const porSku = new Map(achados.map((v) => [v.sku, v]))
  const avisos: string[] = []
  const itens = d.itens.flatMap((item) => {
    const v = porSku.get(item.sku)
    if (!v) {
      avisos.push('Um item da sacola não está mais à venda e saiu da conta.')
      return []
    }
    if (v.estoque < item.quantidade) avisos.push(semEstoque(v))
    const quantidade = Math.min(item.quantidade, v.estoque)
    return quantidade > 0 ? [{ precoCentavos: v.precoCentavos, quantidade }] : []
  })
  if (d.cupom && !cupomValido(d.cupom)) avisos.push('Este cupom não existe ou não vale mais.')
  const t = calcularCentavos({ itens, cupom: d.cupom, pagamento: d.pagamento })
  return {
    subtotal: paraReais(t.subtotal),
    desconto: paraReais(t.desconto),
    descontoPix: paraReais(t.descontoPix),
    frete: paraReais(t.frete),
    total: paraReais(t.total),
    avisos,
  }
}

function semEstoque(v: VariacaoVenda): string {
  const cor = v.cores.find((c) => c.id === v.cor)?.nome ?? v.cor
  const peca = `${v.nome} (${cor}, ${v.tamanho})`
  if (v.estoque === 0) return `${peca} esgotou.`
  return v.estoque === 1 ? `Resta só 1 unidade de ${peca}.` : `Restam só ${v.estoque} unidades de ${peca}.`
}

export interface CriacaoPedido {
  empresaId: number
  clienteId: number
  origem: OrigemPedido
  /** Nome que aparece no histórico. */
  por: string
  entrada: CalculoValidado
  /** No painel, null: vale o endereço do cadastro do cliente. */
  endereco: Endereco | null
  observacoes: string
  chave: string | null
}

/**
 * Cria o pedido inteiro ou nada. A linha do cliente fica travada, então a mesma chave de
 * idempotência enviada duas vezes ao mesmo tempo gera um pedido só. As linhas de estoque
 * também ficam travadas, então a última peça só é vendida uma vez.
 */
export async function criarPedido(ctx: Contexto, d: CriacaoPedido): Promise<{ pedido: Pedido; repetido: boolean }> {
  const resumo = createHash('sha256').update(JSON.stringify([d.origem, d.entrada, d.endereco, d.observacoes])).digest('hex')

  const { id, repetido } = await ctx.banco.transacao(async (tx) => {
    const trava = await clientes.travar(tx, d.empresaId, d.clienteId)
    const cliente = trava && (await clientes.buscar(tx, d.empresaId, d.clienteId))
    if (!cliente) throw erroNoCampo(422, 'clienteId', 'Este cliente não existe.')

    if (d.chave) {
      const anterior = await pedidos.porChave(tx, d.empresaId, d.clienteId, d.chave)
      if (anterior && anterior.resumo !== resumo) {
        throw new ErroApi(409, 'Esta compra mudou desde a primeira tentativa. Revise a sacola e envie de novo.')
      }
      if (anterior) return { id: anterior.id, repetido: true }
    }
    if (!cliente.ativo) throw erroNoCampo(422, 'clienteId', 'Este cliente está desativado.')
    if (d.entrada.cupom && !cupomValido(d.entrada.cupom)) {
      throw erroNoCampo(422, 'cupom', 'Este cupom não existe ou não vale mais.')
    }
    return { id: await inserirPedido(ctx, tx, d, cliente, resumo), repetido: false }
  })

  const pedido = (await pedidos.buscar(ctx.banco, d.empresaId, id)) as Pedido
  return { pedido: await garantirCheckout(ctx, d.empresaId, pedido), repetido }
}

async function inserirPedido(ctx: Contexto, tx: Consulta, d: CriacaoPedido, cliente: Cliente, resumo: string): Promise<number> {
  const achados = await produtos.aVenda(tx, d.empresaId, d.entrada.itens.map((i) => i.sku), true)
  const porSku = new Map(achados.map((v) => [v.sku, v]))
  const erros: ErroDeCampo[] = []
  const itens: (NovoItem & { variacaoId: number })[] = []
  d.entrada.itens.forEach((item, i) => {
    const v = porSku.get(item.sku)
    if (!v) {
      erros.push({ campo: `itens.${i}.sku`, mensagem: 'Este item não está mais à venda.' })
    } else if (v.estoque < item.quantidade) {
      erros.push({ campo: `itens.${i}.quantidade`, mensagem: semEstoque(v) })
    } else {
      const cor = v.cores.find((c) => c.id === v.cor)
      itens.push({
        produtoId: v.produtoId, variacaoId: v.id, slug: v.slug, nome: v.nome, sku: v.sku, cor: cor?.nome ?? v.cor,
        tamanho: v.tamanho, imagem: cor?.imagens[0] ?? '', quantidade: item.quantidade, precoCentavos: v.precoCentavos,
      })
    }
  })
  if (erros.length > 0) throw new ErroApi(409, erros.length === 1 ? (erros[0] as ErroDeCampo).mensagem : 'Alguns itens não estão disponíveis.', erros)

  const totais = calcularCentavos({ itens, cupom: d.entrada.cupom, pagamento: d.entrada.pagamento })
  let codigo = gerarCodigoPedido()
  while (await pedidos.codigoExiste(tx, codigo)) codigo = gerarCodigoPedido()

  const cobranca =
    ctx.provedor.tipo === 'local'
      ? ctx.provedor.gerar({ codigo, forma: d.entrada.pagamento, totalCentavos: totais.total })
      : { pixCopiaECola: null, boletoLinha: null }

  const agora = ctx.agora()
  const id = await pedidos.inserir(tx, {
    empresaId: d.empresaId, codigo, origem: d.origem, cliente, endereco: d.endereco ?? cliente.endereco, itens, totais,
    cupom: d.entrada.cupom, status: 'Pendente', forma: d.entrada.pagamento, situacao: 'aguardando', provedor: ctx.provedor.nome,
    ...cobranca, idempotencia: d.chave ? { chave: d.chave, resumo } : null, observacoes: d.observacoes, criadoEm: agora,
    historico: [{ status: 'Pendente', por: d.por, em: agora }],
  })
  await produtos.baixarEstoque(tx, d.empresaId, itens.map((i) => ({ id: i.variacaoId, quantidade: i.quantidade })))
  // Primeira compra: o endereço de entrega passa a ser o do cadastro.
  if (!cliente.endereco && d.endereco) {
    await clientes.atualizar(tx, d.empresaId, cliente.id, { ...cliente, endereco: d.endereco })
  }
  return id
}

/**
 * Fala com o provedor fora da transação, para não segurar travas durante a rede. Se falhar,
 * o pedido continua salvo e reenviar com a mesma chave tenta abrir o pagamento de novo.
 */
async function garantirCheckout(ctx: Contexto, empresaId: number, pedido: Pedido): Promise<Pedido> {
  if (ctx.provedor.tipo !== 'externo' || pedido.pagamento.provedor !== ctx.provedor.nome) return pedido
  if (pedido.pagamento.checkoutUrl || pedido.status !== 'Pendente') return pedido
  const { referencia, url } = await ctx.provedor.criarCheckout({
    codigo: pedido.codigo, forma: pedido.pagamento.forma, totalCentavos: Math.round(pedido.total * 100),
  })
  await pedidos.gravarCobranca(ctx.banco, empresaId, pedido.id, referencia, url)
  return (await pedidos.buscar(ctx.banco, empresaId, pedido.id)) as Pedido
}

export async function verPedido(ctx: Contexto, empresaId: number, id: number): Promise<Pedido> {
  const pedido = await pedidos.buscar(ctx.banco, empresaId, id)
  if (!pedido) throw naoEncontrado('Este pedido')
  return pedido
}

/** O cliente vê as etapas, mas não o nome de quem da equipe mexeu nem as anotações internas. */
export const paraLoja = (p: Pedido): Pedido => ({
  ...p,
  observacoes: '',
  historico: p.historico.map((e) => ({ ...e, por: e.por === 'Pagamento' ? e.por : 'Loja' })),
})

export async function verPedidoDaLoja(ctx: Contexto, clienteId: number, codigo: string): Promise<Pedido> {
  const pedido = await pedidos.porCodigo(ctx.banco, EMPRESA_LOJA, clienteId, codigo)
  if (!pedido) throw naoEncontrado('Este pedido')
  return paraLoja(pedido)
}

async function aplicarStatus(ctx: Contexto, tx: Consulta, p: PedidoTravado, novo: StatusPedido, por: string): Promise<void> {
  await pedidos.mudar(tx, p.empresaId, p.id, novo, situacaoAposStatus(p.situacao, novo))
  await pedidos.registrar(tx, p.empresaId, p.id, novo, por, ctx.agora())
  if (novo === 'Cancelado') await produtos.devolverEstoque(tx, p.empresaId, p.id)
}

export async function mudarStatus(ctx: Contexto, empresaId: number, id: number, novo: StatusPedido, por: string): Promise<Pedido> {
  await ctx.banco.transacao(async (tx) => {
    const p = await pedidos.travar(tx, empresaId, id)
    if (!p) throw naoEncontrado('Este pedido')
    if (!podeMudarStatus(p.status, novo)) {
      throw new ErroApi(409, `Um pedido "${ROTULO_STATUS[p.status]}" não pode ir para "${ROTULO_STATUS[novo]}".`)
    }
    if (p.provedor === 'mercadopago') {
      // Dinheiro de verdade: o painel não diz que foi pago nem estornado sem o provedor confirmar.
      if (novo === 'Pago' && p.origem === 'loja') {
        throw new ErroApi(409, 'Este pagamento é confirmado pelo Mercado Pago. O status muda sozinho.')
      }
      if (novo === 'Cancelado' && p.situacao === 'aprovado') {
        throw new ErroApi(409, 'Este pedido já foi pago. Faça o estorno no Mercado Pago e ele será cancelado sozinho.')
      }
    }
    await aplicarStatus(ctx, tx, p, novo, por)
  })
  return verPedido(ctx, empresaId, id)
}

export async function simularPagamento(ctx: Contexto, clienteId: number, codigo: string, resultado: 'aprovado' | 'recusado'): Promise<Pedido> {
  if (ctx.provedor.tipo !== 'local') throw naoEncontrado('Este endereço')
  await ctx.banco.transacao(async (tx) => {
    const p = await pedidos.travarPorCodigo(tx, codigo)
    if (!p || p.empresaId !== EMPRESA_LOJA || p.clienteId !== clienteId || p.provedor !== 'demonstracao') {
      throw naoEncontrado('Este pedido')
    }
    if (p.status !== 'Pendente') throw new ErroApi(409, 'Este pedido não está mais aguardando pagamento.')
    if (resultado === 'aprovado') await aplicarStatus(ctx, tx, p, 'Pago', 'Pagamento')
    else await pedidos.mudar(tx, p.empresaId, p.id, p.status, 'recusado')
  })
  return verPedidoDaLoja(ctx, clienteId, codigo)
}

/** Aplica o que o provedor confirmou. O mesmo aviso pode chegar várias vezes sem mudar nada. */
export async function aplicarAviso(ctx: Contexto, aviso: AvisoPagamento): Promise<void> {
  if (aviso.resultado === 'aguardando') return
  await ctx.banco.transacao(async (tx) => {
    const p = await pedidos.travarPorCodigo(tx, aviso.codigo)
    if (!p || p.provedor !== 'mercadopago') return

    if (aviso.resultado === 'aprovado') {
      if (aviso.moeda !== 'BRL' || aviso.valorCentavos !== p.totalCentavos) {
        console.warn(`[pagamento] ${p.codigo}: valor recebido não bate com o pedido, nada foi alterado`)
        return
      }
      if (p.provedorPagamento === aviso.pagamentoId) return
      if (p.status === 'Pendente') {
        await pedidos.gravarPagamento(tx, p.empresaId, p.id, aviso.pagamentoId)
        await aplicarStatus(ctx, tx, p, 'Pago', 'Pagamento')
      } else {
        // Pagou depois do cancelamento ou pagou duas vezes: alguém precisa devolver.
        await pedidos.anotar(
          tx, p.empresaId, p.id, `Pagamento ${aviso.pagamentoId} aprovado`,
          ` com o pedido em "${ROTULO_STATUS[p.status]}". Confira e devolva no Mercado Pago.`,
        )
        if (p.status === 'Cancelado') {
          await pedidos.gravarPagamento(tx, p.empresaId, p.id, aviso.pagamentoId)
          await pedidos.mudar(tx, p.empresaId, p.id, p.status, 'aprovado')
        }
      }
      return
    }

    if (aviso.resultado === 'recusado') {
      // Uma tentativa recusada não encerra o pedido: a pessoa pode pagar de novo.
      if (p.status === 'Pendente') await pedidos.mudar(tx, p.empresaId, p.id, p.status, 'recusado')
      return
    }

    // Estorno só vale para o pagamento que confirmou este pedido.
    if (p.provedorPagamento !== aviso.pagamentoId || p.situacao === 'estornado') return
    if (podeCancelar(p.status)) await aplicarStatus(ctx, tx, p, 'Cancelado', 'Pagamento')
    else await pedidos.mudar(tx, p.empresaId, p.id, p.status, 'estornado')
  })
}
