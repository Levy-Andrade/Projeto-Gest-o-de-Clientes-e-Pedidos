// Números do painel calculados em memória (modo demonstração).
// A API faz a mesma conta em SQL e um teste compara os dois resultados.
import type { Cliente, Pedido, PeriodoResumo, Produto, Resumo } from './tipos.js'
import { ESTOQUE_BAIXO, TODOS_STATUS, contaNoFaturamento, paraCentavos, paraReais } from './regras.js'

const DIA_MS = 86_400_000
// Horário de Brasília. O Brasil não tem horário de verão desde 2019.
const FUSO_MS = 3 * 3_600_000

/** Dia do calendário (AAAA-MM-DD) no horário de Brasília. */
export function diaBrasilia(data: Date | string): string {
  return new Date(new Date(data).getTime() - FUSO_MS).toISOString().slice(0, 10)
}

/** Limites do período pedido (com hoje incluído) e do período anterior de mesmo tamanho. */
export function limitesDoPeriodo(dias: number, hoje: Date): { anterior: Date; inicio: Date; fim: Date } {
  const inicioDeHoje = Date.parse(`${diaBrasilia(hoje)}T00:00:00Z`) + FUSO_MS
  const inicio = inicioDeHoje - (dias - 1) * DIA_MS
  return {
    anterior: new Date(inicio - dias * DIA_MS),
    inicio: new Date(inicio),
    fim: new Date(inicioDeHoje + DIA_MS),
  }
}

function somar(pedidos: readonly Pedido[]): number {
  return pedidos.reduce((s, p) => s + paraCentavos(p.total), 0)
}

function ticket(pedidos: readonly Pedido[]): number {
  return pedidos.length === 0 ? 0 : paraReais(Math.round(somar(pedidos) / pedidos.length))
}

export function calcularResumo(entrada: {
  pedidos: readonly Pedido[]
  clientes: readonly Pick<Cliente, 'criadoEm'>[]
  produtos: readonly Produto[]
  dias: PeriodoResumo
  hoje: Date
}): Resumo {
  const { pedidos, clientes, produtos, dias } = entrada
  const { anterior, inicio, fim } = limitesDoPeriodo(dias, entrada.hoje)
  const entre = (iso: string, de: Date, ate: Date) => {
    const t = Date.parse(iso)
    return t >= de.getTime() && t < ate.getTime()
  }

  const doPeriodo = pedidos.filter((p) => entre(p.criadoEm, inicio, fim))
  const doAnterior = pedidos.filter((p) => entre(p.criadoEm, anterior, inicio))
  const faturados = doPeriodo.filter((p) => contaNoFaturamento(p.status))
  const faturadosAntes = doAnterior.filter((p) => contaNoFaturamento(p.status))

  const vendasPorDia = Array.from({ length: dias }, (_, i) => {
    const dia = diaBrasilia(new Date(inicio.getTime() + i * DIA_MS))
    const doDia = doPeriodo.filter((p) => diaBrasilia(p.criadoEm) === dia)
    return {
      dia,
      total: paraReais(somar(doDia.filter((p) => contaNoFaturamento(p.status)))),
      pedidos: doDia.length,
    }
  })

  const porId = new Map(produtos.map((p) => [p.id, p]))
  const categorias = new Map<string, number>()
  const vendidos = new Map<number, Resumo['maisVendidos'][number]>()
  for (const item of faturados.flatMap((p) => p.itens)) {
    const produto = porId.get(item.produtoId)
    const categoria = produto?.categoria ?? 'Outros'
    categorias.set(categoria, (categorias.get(categoria) ?? 0) + paraCentavos(item.total))
    const linha = vendidos.get(item.produtoId) ?? {
      produtoId: item.produtoId,
      nome: produto?.nome ?? item.nome,
      imagem: produto?.cores[0]?.imagens[0] ?? item.imagem,
      quantidade: 0,
      total: 0,
    }
    linha.quantidade += item.quantidade
    linha.total = paraReais(paraCentavos(linha.total) + paraCentavos(item.total))
    vendidos.set(item.produtoId, linha)
  }

  return {
    faturamento: paraReais(somar(faturados)),
    faturamentoAnterior: paraReais(somar(faturadosAntes)),
    pedidos: doPeriodo.length,
    pedidosAnterior: doAnterior.length,
    ticketMedio: ticket(faturados),
    ticketMedioAnterior: ticket(faturadosAntes),
    clientesNovos: clientes.filter((c) => entre(c.criadoEm, inicio, fim)).length,
    clientesNovosAnterior: clientes.filter((c) => entre(c.criadoEm, anterior, inicio)).length,
    vendasPorDia,
    porStatus: TODOS_STATUS.map((status) => {
      const doStatus = doPeriodo.filter((p) => p.status === status)
      return { status, quantidade: doStatus.length, total: paraReais(somar(doStatus)) }
    }),
    porCategoria: [...categorias]
      .map(([categoria, total]) => ({ categoria, total: paraReais(total) }))
      .sort((a, b) => b.total - a.total || (a.categoria < b.categoria ? -1 : 1)),
    maisVendidos: [...vendidos.values()]
      .sort((a, b) => b.quantidade - a.quantidade || b.total - a.total || a.produtoId - b.produtoId)
      .slice(0, 5),
    estoqueBaixo: produtos
      .filter((p) => p.ativo)
      .flatMap((p) =>
        p.variacoes
          .filter((v) => v.estoque <= ESTOQUE_BAIXO)
          .map((v) => ({
            sku: v.sku,
            produtoId: p.id,
            nome: p.nome,
            cor: p.cores.find((c) => c.id === v.cor)?.nome ?? v.cor,
            tamanho: v.tamanho,
            estoque: v.estoque,
          })),
      )
      .sort((a, b) => a.estoque - b.estoque || (a.sku < b.sku ? -1 : 1)),
    ultimosPedidos: [...pedidos]
      .sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm) || b.id - a.id)
      .slice(0, 6),
  }
}
