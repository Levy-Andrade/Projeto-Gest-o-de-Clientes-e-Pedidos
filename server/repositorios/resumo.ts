import { ESTOQUE_BAIXO, TODOS_STATUS, paraReais } from '../../compartilhado/regras.js'
import { diaBrasilia, limitesDoPeriodo } from '../../compartilhado/resumo.js'
import type { PeriodoResumo, Resumo, StatusPedido } from '../../compartilhado/tipos.js'
import type { Consulta } from '../banco/tipos.js'
import { pedidos } from './pedidos.js'

const FATURADO = `status NOT IN ('Pendente', 'Cancelado')`

/** Mesma conta de `compartilhado/resumo.ts`, feita no banco. Um teste compara as duas. */
export async function resumoDoPainel(c: Consulta, empresaId: number, dias: PeriodoResumo, hoje: Date): Promise<Resumo> {
  const { anterior, inicio, fim } = limitesDoPeriodo(dias, hoje)
  const periodo = [empresaId, inicio.toISOString(), fim.toISOString()]
  const comAnterior = [empresaId, anterior.toISOString(), inicio.toISOString(), fim.toISOString()]

  const [geral] = await c.consultar<Record<'atual' | 'antes' | 'faturados' | 'faturados_antes' | 'pedidos' | 'pedidos_antes', number>>(
    `SELECT coalesce(sum(total_centavos) FILTER (WHERE atual AND faturado), 0)::float8 AS atual,
            coalesce(sum(total_centavos) FILTER (WHERE NOT atual AND faturado), 0)::float8 AS antes,
            count(*) FILTER (WHERE atual AND faturado)::int AS faturados,
            count(*) FILTER (WHERE NOT atual AND faturado)::int AS faturados_antes,
            count(*) FILTER (WHERE atual)::int AS pedidos,
            count(*) FILTER (WHERE NOT atual)::int AS pedidos_antes
     FROM (SELECT total_centavos, criado_em >= $3 AS atual, ${FATURADO} AS faturado
           FROM pedidos WHERE empresa_id = $1 AND criado_em >= $2 AND criado_em < $4) p`,
    comAnterior,
  )
  const [novos] = await c.consultar<{ atual: number; antes: number }>(
    `SELECT count(*) FILTER (WHERE criado_em >= $3)::int AS atual, count(*) FILTER (WHERE criado_em < $3)::int AS antes
     FROM clientes WHERE empresa_id = $1 AND criado_em >= $2 AND criado_em < $4`,
    comAnterior,
  )
  const porDia = await c.consultar<{ dia: string; total: number; pedidos: number }>(
    `SELECT to_char(criado_em AT TIME ZONE INTERVAL '-03:00', 'YYYY-MM-DD') AS dia,
            coalesce(sum(total_centavos) FILTER (WHERE ${FATURADO}), 0)::float8 AS total, count(*)::int AS pedidos
     FROM pedidos WHERE empresa_id = $1 AND criado_em >= $2 AND criado_em < $3 GROUP BY 1`,
    periodo,
  )
  const porStatus = await c.consultar<{ status: StatusPedido; quantidade: number; total: number }>(
    `SELECT status, count(*)::int AS quantidade, sum(total_centavos)::float8 AS total
     FROM pedidos WHERE empresa_id = $1 AND criado_em >= $2 AND criado_em < $3 GROUP BY status`,
    periodo,
  )
  const porCategoria = await c.consultar<{ categoria: string; total: number }>(
    `SELECT pr.categoria, sum(i.total_centavos)::float8 AS total
     FROM itens_pedido i
     JOIN pedidos p ON p.empresa_id = i.empresa_id AND p.id = i.pedido_id
     JOIN produtos pr ON pr.empresa_id = i.empresa_id AND pr.id = i.produto_id
     WHERE i.empresa_id = $1 AND p.criado_em >= $2 AND p.criado_em < $3 AND p.${FATURADO}
     GROUP BY pr.categoria ORDER BY total DESC, pr.categoria COLLATE "C"`,
    periodo,
  )
  const maisVendidos = await c.consultar<Resumo['maisVendidos'][number]>(
    `SELECT pr.id AS "produtoId", pr.nome, coalesce(pr.cores->0->'imagens'->>0, '') AS imagem,
            sum(i.quantidade)::int AS quantidade, sum(i.total_centavos)::float8 AS total
     FROM itens_pedido i
     JOIN pedidos p ON p.empresa_id = i.empresa_id AND p.id = i.pedido_id
     JOIN produtos pr ON pr.empresa_id = i.empresa_id AND pr.id = i.produto_id
     WHERE i.empresa_id = $1 AND p.criado_em >= $2 AND p.criado_em < $3 AND p.${FATURADO}
     GROUP BY pr.id ORDER BY quantidade DESC, total DESC, pr.id LIMIT 5`,
    periodo,
  )
  const estoqueBaixo = await c.consultar<Resumo['estoqueBaixo'][number]>(
    `SELECT v.sku, p.id AS "produtoId", p.nome, coalesce(cor.item->>'nome', v.cor) AS cor, v.tamanho, v.estoque
     FROM variacoes v
     JOIN produtos p ON p.empresa_id = v.empresa_id AND p.id = v.produto_id
     LEFT JOIN LATERAL (SELECT item FROM jsonb_array_elements(p.cores) AS item WHERE item->>'id' = v.cor LIMIT 1) cor ON true
     WHERE v.empresa_id = $1 AND p.ativo AND v.estoque <= $2
     ORDER BY v.estoque, v.sku COLLATE "C"`,
    [empresaId, ESTOQUE_BAIXO],
  )

  const g = geral ?? { atual: 0, antes: 0, faturados: 0, faturados_antes: 0, pedidos: 0, pedidos_antes: 0 }
  const media = (soma: number, n: number) => (n === 0 ? 0 : paraReais(Math.round(soma / n)))
  const doDia = new Map(porDia.map((d) => [d.dia, d]))
  const doStatus = new Map(porStatus.map((s) => [s.status, s]))
  return {
    faturamento: paraReais(g.atual),
    faturamentoAnterior: paraReais(g.antes),
    pedidos: g.pedidos,
    pedidosAnterior: g.pedidos_antes,
    ticketMedio: media(g.atual, g.faturados),
    ticketMedioAnterior: media(g.antes, g.faturados_antes),
    clientesNovos: novos?.atual ?? 0,
    clientesNovosAnterior: novos?.antes ?? 0,
    vendasPorDia: Array.from({ length: dias }, (_, i) => {
      const dia = diaBrasilia(new Date(inicio.getTime() + i * 86_400_000))
      const linha = doDia.get(dia)
      return { dia, total: paraReais(linha?.total ?? 0), pedidos: linha?.pedidos ?? 0 }
    }),
    porStatus: TODOS_STATUS.map((status) => {
      const linha = doStatus.get(status)
      return { status, quantidade: linha?.quantidade ?? 0, total: paraReais(linha?.total ?? 0) }
    }),
    porCategoria: porCategoria.map((l) => ({ ...l, total: paraReais(l.total) })),
    maisVendidos: maisVendidos.map((l) => ({ ...l, total: paraReais(l.total) })),
    estoqueBaixo,
    ultimosPedidos: await pedidos.ultimos(c, empresaId, 6),
  }
}
