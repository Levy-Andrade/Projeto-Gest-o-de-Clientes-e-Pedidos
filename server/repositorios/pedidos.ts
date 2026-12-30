import type { TotaisCentavos } from '../../compartilhado/regras.js'
import { paraReais } from '../../compartilhado/regras.js'
import type {
  Endereco,
  EventoPedido,
  FormaPagamento,
  ItemPedido,
  Lista,
  OrigemPedido,
  Pagamento,
  Pedido,
  SituacaoPagamento,
  StatusPedido,
} from '../../compartilhado/tipos.js'
import type { Consulta } from '../banco/tipos.js'
import type { FiltroPedidos } from '../validacao.js'
import { Filtros, contendo, montarLista } from './filtros.js'

interface LinhaPedido {
  id: number
  codigo: string
  origem: OrigemPedido
  cliente_id: number
  cliente_nome: string
  cliente_email: string
  cliente_telefone: string
  endereco: Endereco | null
  subtotal_centavos: number
  desconto_centavos: number
  desconto_pix_centavos: number
  frete_centavos: number
  total_centavos: number
  cupom: string | null
  status: StatusPedido
  forma: FormaPagamento
  situacao: SituacaoPagamento
  provedor: Pagamento['provedor']
  pix_copia_cola: string | null
  boleto_linha: string | null
  checkout_url: string | null
  observacoes: string
  criado_em: Date
}

interface LinhaItem {
  pedido_id: number
  produto_id: number
  slug: string
  nome: string
  sku: string
  cor: string
  tamanho: string
  imagem: string
  quantidade: number
  preco_unitario_centavos: number
  total_centavos: number
}

const COLUNAS = `p.id, p.codigo, p.origem, p.cliente_id, p.cliente_nome, p.cliente_email, p.cliente_telefone, p.endereco,
  p.subtotal_centavos, p.desconto_centavos, p.desconto_pix_centavos, p.frete_centavos, p.total_centavos, p.cupom, p.status,
  p.forma, p.situacao, p.provedor, p.pix_copia_cola, p.boleto_linha, p.checkout_url, p.observacoes, p.criado_em`

const ORDENS: Record<FiltroPedidos['ordem']['campo'], string> = {
  criadoEm: 'p.criado_em',
  total: 'p.total_centavos',
  codigo: 'p.codigo',
  cliente: 'sem_acento(p.cliente_nome)',
}

/** Busca itens e histórico de todos os pedidos da página em duas consultas, e não uma por pedido. */
async function completar(c: Consulta, empresaId: number, linhas: LinhaPedido[]): Promise<Pedido[]> {
  if (linhas.length === 0) return []
  const ids = linhas.map((l) => l.id)
  const itens = await c.consultar<LinhaItem>(
    `SELECT pedido_id, produto_id, slug, nome, sku, cor, tamanho, imagem, quantidade, preco_unitario_centavos, total_centavos
     FROM itens_pedido WHERE empresa_id = $1 AND pedido_id = ANY($2::int[]) ORDER BY id`,
    [empresaId, ids],
  )
  const eventos = await c.consultar<{ pedido_id: number; status: StatusPedido; em: Date; por: string }>(
    'SELECT pedido_id, status, em, por FROM eventos_pedido WHERE empresa_id = $1 AND pedido_id = ANY($2::int[]) ORDER BY id',
    [empresaId, ids],
  )
  const itensDe = Map.groupBy(itens, (i) => i.pedido_id)
  const eventosDe = Map.groupBy(eventos, (e) => e.pedido_id)
  return linhas.map((l) => ({
    id: l.id,
    codigo: l.codigo,
    origem: l.origem,
    clienteId: l.cliente_id,
    cliente: { nome: l.cliente_nome, email: l.cliente_email, telefone: l.cliente_telefone },
    endereco: l.endereco,
    itens: (itensDe.get(l.id) ?? []).map(
      (i): ItemPedido => ({
        produtoId: i.produto_id,
        slug: i.slug,
        nome: i.nome,
        sku: i.sku,
        cor: i.cor,
        tamanho: i.tamanho,
        imagem: i.imagem,
        quantidade: i.quantidade,
        precoUnitario: paraReais(i.preco_unitario_centavos),
        total: paraReais(i.total_centavos),
      }),
    ),
    subtotal: paraReais(l.subtotal_centavos),
    desconto: paraReais(l.desconto_centavos),
    descontoPix: paraReais(l.desconto_pix_centavos),
    frete: paraReais(l.frete_centavos),
    total: paraReais(l.total_centavos),
    cupom: l.cupom,
    status: l.status,
    pagamento: {
      forma: l.forma,
      situacao: l.situacao,
      provedor: l.provedor,
      ...(l.pix_copia_cola ? { pixCopiaECola: l.pix_copia_cola } : {}),
      ...(l.boleto_linha ? { boletoLinha: l.boleto_linha } : {}),
      ...(l.checkout_url ? { checkoutUrl: l.checkout_url } : {}),
    },
    historico: (eventosDe.get(l.id) ?? []).map(
      (e): EventoPedido => ({ status: e.status, em: e.em.toISOString(), por: e.por }),
    ),
    observacoes: l.observacoes,
    criadoEm: l.criado_em.toISOString(),
  }))
}

export interface NovoItem {
  produtoId: number
  variacaoId: number | null
  slug: string
  nome: string
  sku: string
  cor: string
  tamanho: string
  imagem: string
  quantidade: number
  precoCentavos: number
}

export interface NovoPedido {
  empresaId: number
  codigo: string
  origem: OrigemPedido
  cliente: { id: number; nome: string; email: string; telefone: string }
  endereco: Endereco | null
  itens: NovoItem[]
  totais: TotaisCentavos
  cupom: string | null
  status: StatusPedido
  forma: FormaPagamento
  situacao: SituacaoPagamento
  provedor: Pagamento['provedor']
  pixCopiaECola: string | null
  boletoLinha: string | null
  idempotencia: { chave: string; resumo: string } | null
  observacoes: string
  criadoEm: Date
  historico: { status: StatusPedido; por: string; em: Date }[]
}

/** O necessário para decidir uma mudança, lido com a linha travada. */
export interface PedidoTravado {
  id: number
  empresaId: number
  codigo: string
  origem: OrigemPedido
  clienteId: number
  status: StatusPedido
  situacao: SituacaoPagamento
  provedor: Pagamento['provedor']
  provedorPagamento: string | null
  totalCentavos: number
}

const COLUNAS_TRAVA = `id, empresa_id AS "empresaId", codigo, origem, cliente_id AS "clienteId", status, situacao, provedor,
  provedor_pagamento AS "provedorPagamento", total_centavos AS "totalCentavos"`

export const pedidos = {
  async listar(c: Consulta, empresaId: number, f: FiltroPedidos): Promise<Lista<Pedido>> {
    const filtros = new Filtros(empresaId, 'p.empresa_id')
    if (f.status?.length) filtros.e('p.status = ANY(?::text[])', f.status)
    if (f.origem) filtros.e('p.origem = ?', f.origem)
    if (f.clienteId) filtros.e('p.cliente_id = ?', f.clienteId)
    // Os dias são do calendário de Brasília e o dia final entra inteiro.
    if (f.de) filtros.e(`p.criado_em >= ?::timestamptz`, `${f.de}T00:00:00-03:00`)
    if (f.ate) filtros.e(`p.criado_em < ?::timestamptz + interval '1 day'`, `${f.ate}T00:00:00-03:00`)
    if (f.busca) filtros.e('p.codigo LIKE upper(?) OR sem_acento(p.cliente_nome) LIKE sem_acento(?)', contendo(f.busca))
    const [total] = await c.consultar<{ n: number }>(`SELECT count(*)::int AS n FROM pedidos p ${filtros.where}`, filtros.valores)
    const { sql, valores } = filtros.pagina(f.pagina, f.porPagina)
    const sentido = f.ordem.decrescente ? 'DESC' : 'ASC'
    const linhas = await c.consultar<LinhaPedido>(
      `SELECT ${COLUNAS} FROM pedidos p ${filtros.where} ORDER BY ${ORDENS[f.ordem.campo]} ${sentido}, p.id ${sentido} ${sql}`,
      valores,
    )
    return montarLista(await completar(c, empresaId, linhas), total?.n ?? 0, f.pagina, f.porPagina)
  },

  async doCliente(c: Consulta, empresaId: number, clienteId: number): Promise<Pedido[]> {
    const linhas = await c.consultar<LinhaPedido>(
      `SELECT ${COLUNAS} FROM pedidos p WHERE p.empresa_id = $1 AND p.cliente_id = $2 ORDER BY p.criado_em DESC, p.id DESC LIMIT 200`,
      [empresaId, clienteId],
    )
    return completar(c, empresaId, linhas)
  },

  async ultimos(c: Consulta, empresaId: number, quantos: number): Promise<Pedido[]> {
    const linhas = await c.consultar<LinhaPedido>(
      `SELECT ${COLUNAS} FROM pedidos p WHERE p.empresa_id = $1 ORDER BY p.criado_em DESC, p.id DESC LIMIT $2`,
      [empresaId, quantos],
    )
    return completar(c, empresaId, linhas)
  },

  async buscar(c: Consulta, empresaId: number, id: number): Promise<Pedido | null> {
    const linhas = await c.consultar<LinhaPedido>(`SELECT ${COLUNAS} FROM pedidos p WHERE p.empresa_id = $1 AND p.id = $2`, [empresaId, id])
    return (await completar(c, empresaId, linhas))[0] ?? null
  },

  /** O cliente faz parte da busca: pedido de outra pessoa simplesmente não é encontrado. */
  async porCodigo(c: Consulta, empresaId: number, clienteId: number, codigo: string): Promise<Pedido | null> {
    const linhas = await c.consultar<LinhaPedido>(
      `SELECT ${COLUNAS} FROM pedidos p WHERE p.empresa_id = $1 AND p.cliente_id = $2 AND p.codigo = $3`,
      [empresaId, clienteId, codigo],
    )
    return (await completar(c, empresaId, linhas))[0] ?? null
  },

  async porChave(c: Consulta, empresaId: number, clienteId: number, chave: string): Promise<{ id: number; resumo: string } | null> {
    const [l] = await c.consultar<{ id: number; resumo: string }>(
      `SELECT id, resumo_requisicao AS resumo FROM pedidos
       WHERE empresa_id = $1 AND cliente_id = $2 AND chave_idempotencia = $3`,
      [empresaId, clienteId, chave],
    )
    return l ?? null
  },

  async codigoExiste(c: Consulta, codigo: string): Promise<boolean> {
    return (await c.consultar('SELECT 1 FROM pedidos WHERE codigo = $1', [codigo])).length > 0
  },

  async travar(c: Consulta, empresaId: number, id: number): Promise<PedidoTravado | null> {
    const [l] = await c.consultar<PedidoTravado>(
      `SELECT ${COLUNAS_TRAVA} FROM pedidos WHERE empresa_id = $1 AND id = $2 FOR UPDATE`,
      [empresaId, id],
    )
    return l ?? null
  },

  /** Única busca sem empresa: o aviso do provedor de pagamento só traz o código, que é único. */
  async travarPorCodigo(c: Consulta, codigo: string): Promise<PedidoTravado | null> {
    const [l] = await c.consultar<PedidoTravado>(`SELECT ${COLUNAS_TRAVA} FROM pedidos WHERE codigo = $1 FOR UPDATE`, [codigo])
    return l ?? null
  },

  async inserir(c: Consulta, p: NovoPedido): Promise<number> {
    const [l] = await c.consultar<{ id: number }>(
      `INSERT INTO pedidos (empresa_id, codigo, origem, cliente_id, cliente_nome, cliente_email, cliente_telefone, endereco,
         subtotal_centavos, desconto_centavos, desconto_pix_centavos, frete_centavos, total_centavos, cupom, status, forma,
         situacao, provedor, pix_copia_cola, boleto_linha, chave_idempotencia, resumo_requisicao, observacoes, criado_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
       RETURNING id`,
      [
        p.empresaId, p.codigo, p.origem, p.cliente.id, p.cliente.nome, p.cliente.email, p.cliente.telefone,
        p.endereco && JSON.stringify(p.endereco),
        p.totais.subtotal, p.totais.desconto, p.totais.descontoPix, p.totais.frete, p.totais.total,
        p.cupom, p.status, p.forma, p.situacao, p.provedor, p.pixCopiaECola, p.boletoLinha,
        p.idempotencia?.chave ?? null, p.idempotencia?.resumo ?? null, p.observacoes, p.criadoEm.toISOString(),
      ],
    )
    const id = (l as { id: number }).id
    await c.consultar(
      `INSERT INTO itens_pedido (empresa_id, pedido_id, produto_id, variacao_id, slug, nome, sku, cor, tamanho, imagem,
                                 quantidade, preco_unitario_centavos, total_centavos)
       SELECT $1, $2, n.produto_id, n.variacao_id, n.slug, n.nome, n.sku, n.cor, n.tamanho, n.imagem, n.quantidade, n.preco,
              n.quantidade * n.preco
       FROM unnest($3::int[], $4::int[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[], $11::int[], $12::int[])
            WITH ORDINALITY AS n (produto_id, variacao_id, slug, nome, sku, cor, tamanho, imagem, quantidade, preco, posicao)
       ORDER BY n.posicao`,
      [
        p.empresaId, id,
        p.itens.map((i) => i.produtoId), p.itens.map((i) => i.variacaoId), p.itens.map((i) => i.slug), p.itens.map((i) => i.nome),
        p.itens.map((i) => i.sku), p.itens.map((i) => i.cor), p.itens.map((i) => i.tamanho), p.itens.map((i) => i.imagem),
        p.itens.map((i) => i.quantidade), p.itens.map((i) => i.precoCentavos),
      ],
    )
    for (const evento of p.historico) await pedidos.registrar(c, p.empresaId, id, evento.status, evento.por, evento.em)
    return id
  },

  async registrar(c: Consulta, empresaId: number, id: number, status: StatusPedido, por: string, em: Date): Promise<void> {
    await c.consultar('INSERT INTO eventos_pedido (empresa_id, pedido_id, status, por, em) VALUES ($1, $2, $3, $4, $5)', [
      empresaId, id, status, por, em.toISOString(),
    ])
  },

  async mudar(c: Consulta, empresaId: number, id: number, status: StatusPedido, situacao: SituacaoPagamento): Promise<void> {
    await c.consultar('UPDATE pedidos SET status = $3, situacao = $4 WHERE empresa_id = $1 AND id = $2', [empresaId, id, status, situacao])
  },

  async gravarPagamento(c: Consulta, empresaId: number, id: number, pagamentoId: string): Promise<void> {
    await c.consultar('UPDATE pedidos SET provedor_pagamento = $3 WHERE empresa_id = $1 AND id = $2', [empresaId, id, pagamentoId])
  },

  /** Acrescenta uma anotação interna, uma vez só para cada `inicio`. */
  async anotar(c: Consulta, empresaId: number, id: number, inicio: string, resto: string): Promise<void> {
    await c.consultar(
      `UPDATE pedidos SET observacoes = trim(observacoes || ' ' || $3::text || $4::text)
       WHERE empresa_id = $1 AND id = $2 AND position($3::text IN observacoes) = 0`,
      [empresaId, id, inicio, resto],
    )
  },

  async gravarCobranca(c: Consulta, empresaId: number, id: number, referencia: string, checkoutUrl: string): Promise<void> {
    await c.consultar(
      `UPDATE pedidos SET provedor_referencia = $3, checkout_url = $4
       WHERE empresa_id = $1 AND id = $2 AND checkout_url IS NULL`,
      [empresaId, id, referencia, checkoutUrl],
    )
  },
}
