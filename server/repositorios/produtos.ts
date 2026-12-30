import { ESTOQUE_BAIXO, paraCentavos, paraReais } from '../../compartilhado/regras.js'
import type { Cor, Lista, Produto, Variacao } from '../../compartilhado/tipos.js'
import type { Consulta } from '../banco/tipos.js'
import type { FiltroProdutos, ProdutoValidado } from '../validacao.js'
import { Filtros, contendo, montarLista } from './filtros.js'

interface LinhaProduto {
  id: number
  slug: string
  nome: string
  categoria: string
  preco_centavos: number
  preco_antigo_centavos: number | null
  selo: Produto['selo']
  descricao: string
  composicao: string
  modelagem: string
  cores: Cor[]
  tamanhos: string[]
  variacoes: Variacao[]
  ativo: boolean
}

const SELECAO = `
  SELECT p.id, p.slug, p.nome, p.categoria, p.preco_centavos, p.preco_antigo_centavos, p.selo, p.descricao,
         p.composicao, p.modelagem, p.cores, p.tamanhos, p.ativo, v.variacoes
  FROM produtos p
  CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(jsonb_build_object('sku', sku, 'cor', cor, 'tamanho', tamanho, 'estoque', estoque)
                    ORDER BY posicao, id), '[]'::jsonb) AS variacoes,
           coalesce(sum(estoque), 0) AS estoque_total
    FROM variacoes WHERE empresa_id = p.empresa_id AND produto_id = p.id
  ) v`

const ORDENS: Record<FiltroProdutos['ordem']['campo'], string> = {
  nome: 'sem_acento(p.nome)',
  preco: 'p.preco_centavos',
  estoque: 'v.estoque_total',
  criadoEm: 'p.criado_em',
  categoria: 'sem_acento(p.categoria)',
}

const paraProduto = (l: LinhaProduto): Produto => ({
  id: l.id,
  slug: l.slug,
  nome: l.nome,
  categoria: l.categoria,
  preco: paraReais(l.preco_centavos),
  precoAntigo: l.preco_antigo_centavos === null ? null : paraReais(l.preco_antigo_centavos),
  selo: l.selo,
  descricao: l.descricao,
  composicao: l.composicao,
  modelagem: l.modelagem,
  cores: l.cores,
  tamanhos: l.tamanhos,
  variacoes: l.variacoes,
  ativo: l.ativo,
})

const colunas = (d: ProdutoValidado) => [
  d.nome,
  d.categoria,
  paraCentavos(d.preco),
  d.precoAntigo === null ? null : paraCentavos(d.precoAntigo),
  d.selo,
  d.descricao,
  d.composicao,
  d.modelagem,
  JSON.stringify(d.cores),
  d.tamanhos,
  d.ativo ?? true,
]

/** Variação com o que o pedido precisa saber do produto. */
export interface VariacaoVenda {
  id: number
  sku: string
  cor: string
  tamanho: string
  estoque: number
  produtoId: number
  slug: string
  nome: string
  precoCentavos: number
  cores: Cor[]
}

export const produtos = {
  async listar(c: Consulta, empresaId: number, f: FiltroProdutos): Promise<Lista<Produto>> {
    const filtros = new Filtros(empresaId, 'p.empresa_id')
    if (f.ativo !== undefined) filtros.e('p.ativo = ?', f.ativo)
    if (f.categoria) filtros.e('p.categoria = ?', f.categoria)
    if (f.estoque === 'baixo') {
      filtros.e(
        'EXISTS (SELECT 1 FROM variacoes b WHERE b.empresa_id = p.empresa_id AND b.produto_id = p.id AND b.estoque <= ?)',
        ESTOQUE_BAIXO,
      )
    }
    if (f.busca) {
      filtros.e(
        `sem_acento(p.nome) LIKE sem_acento(?) OR sem_acento(p.categoria) LIKE sem_acento(?)
         OR EXISTS (SELECT 1 FROM variacoes b WHERE b.empresa_id = p.empresa_id AND b.produto_id = p.id AND b.sku LIKE upper(?))`,
        contendo(f.busca),
      )
    }
    const [total] = await c.consultar<{ n: number }>(`SELECT count(*)::int AS n FROM produtos p ${filtros.where}`, filtros.valores)
    const { sql, valores } = filtros.pagina(f.pagina, f.porPagina)
    const linhas = await c.consultar<LinhaProduto>(
      `${SELECAO} ${filtros.where} ORDER BY ${ORDENS[f.ordem.campo]} ${f.ordem.decrescente ? 'DESC' : 'ASC'}, p.id ${sql}`,
      valores,
    )
    return montarLista(linhas.map(paraProduto), total?.n ?? 0, f.pagina, f.porPagina)
  },

  async vitrine(c: Consulta, empresaId: number): Promise<Produto[]> {
    const linhas = await c.consultar<LinhaProduto>(`${SELECAO} WHERE p.empresa_id = $1 AND p.ativo ORDER BY p.id`, [empresaId])
    return linhas.map(paraProduto)
  },

  async porSlug(c: Consulta, empresaId: number, slug: string): Promise<Produto | null> {
    const [l] = await c.consultar<LinhaProduto>(`${SELECAO} WHERE p.empresa_id = $1 AND p.slug = $2 AND p.ativo`, [empresaId, slug])
    return l ? paraProduto(l) : null
  },

  async buscar(c: Consulta, empresaId: number, id: number): Promise<Produto | null> {
    const [l] = await c.consultar<LinhaProduto>(`${SELECAO} WHERE p.empresa_id = $1 AND p.id = $2`, [empresaId, id])
    return l ? paraProduto(l) : null
  },

  /** NO KEY UPDATE convive com a chave estrangeira de um pedido em andamento e evita impasse. */
  async travar(c: Consulta, empresaId: number, id: number): Promise<{ ativo: boolean } | null> {
    const [l] = await c.consultar<{ ativo: boolean }>(
      'SELECT ativo FROM produtos WHERE empresa_id = $1 AND id = $2 FOR NO KEY UPDATE',
      [empresaId, id],
    )
    return l ?? null
  },

  async slugsParecidos(c: Consulta, empresaId: number, slug: string): Promise<Set<string>> {
    const linhas = await c.consultar<{ slug: string }>('SELECT slug FROM produtos WHERE empresa_id = $1 AND slug LIKE $2', [
      empresaId,
      `${slug}%`,
    ])
    return new Set(linhas.map((l) => l.slug))
  },

  async skusEmUso(c: Consulta, empresaId: number, prefixo: string): Promise<Set<string>> {
    const linhas = await c.consultar<{ sku: string }>(
      'SELECT sku FROM variacoes WHERE empresa_id = $1 AND left(sku, length($2)) = $2',
      [empresaId, prefixo],
    )
    return new Set(linhas.map((l) => l.sku))
  },

  async inserir(c: Consulta, empresaId: number, slug: string, d: ProdutoValidado): Promise<number> {
    const [l] = await c.consultar<{ id: number }>(
      `INSERT INTO produtos (empresa_id, slug, nome, categoria, preco_centavos, preco_antigo_centavos, selo, descricao,
                             composicao, modelagem, cores, tamanhos, ativo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [empresaId, slug, ...colunas(d)],
    )
    return (l as { id: number }).id
  },

  async atualizar(c: Consulta, empresaId: number, id: number, d: ProdutoValidado): Promise<void> {
    await c.consultar(
      `UPDATE produtos SET nome = $3, categoria = $4, preco_centavos = $5, preco_antigo_centavos = $6, selo = $7,
              descricao = $8, composicao = $9, modelagem = $10, cores = $11, tamanhos = $12, ativo = $13
       WHERE empresa_id = $1 AND id = $2`,
      [empresaId, id, ...colunas(d)],
    )
  },

  /** Deixa o produto exatamente com estas opções, preservando o id das que continuam. */
  async gravarVariacoes(c: Consulta, empresaId: number, produtoId: number, lista: Variacao[]): Promise<void> {
    await c.consultar(
      `DELETE FROM variacoes v WHERE v.empresa_id = $1 AND v.produto_id = $2 AND NOT EXISTS (
         SELECT 1 FROM unnest($3::text[], $4::text[]) AS n (cor, tamanho) WHERE n.cor = v.cor AND n.tamanho = v.tamanho)`,
      [empresaId, produtoId, lista.map((v) => v.cor), lista.map((v) => v.tamanho)],
    )
    await c.consultar(
      `INSERT INTO variacoes (empresa_id, produto_id, sku, cor, tamanho, estoque, posicao)
       SELECT $1, $2, n.sku, n.cor, n.tamanho, n.estoque, n.posicao
       FROM unnest($3::text[], $4::text[], $5::text[], $6::int[]) WITH ORDINALITY AS n (sku, cor, tamanho, estoque, posicao)
       ON CONFLICT (produto_id, cor, tamanho) DO UPDATE
         SET sku = excluded.sku, estoque = excluded.estoque, posicao = excluded.posicao`,
      [empresaId, produtoId, lista.map((v) => v.sku), lista.map((v) => v.cor), lista.map((v) => v.tamanho), lista.map((v) => v.estoque)],
    )
  },

  async definirEstoque(c: Consulta, empresaId: number, sku: string, estoque: number): Promise<number | null> {
    const [l] = await c.consultar<{ produto_id: number }>(
      'UPDATE variacoes SET estoque = $3 WHERE empresa_id = $1 AND sku = $2 RETURNING produto_id',
      [empresaId, sku, estoque],
    )
    return l?.produto_id ?? null
  },

  async foiVendido(c: Consulta, empresaId: number, id: number): Promise<boolean> {
    const linhas = await c.consultar('SELECT 1 FROM itens_pedido WHERE empresa_id = $1 AND produto_id = $2 LIMIT 1', [empresaId, id])
    return linhas.length > 0
  },

  async desativar(c: Consulta, empresaId: number, id: number): Promise<void> {
    await c.consultar('UPDATE produtos SET ativo = false WHERE empresa_id = $1 AND id = $2', [empresaId, id])
  },

  async excluir(c: Consulta, empresaId: number, id: number): Promise<void> {
    await c.consultar('DELETE FROM produtos WHERE empresa_id = $1 AND id = $2', [empresaId, id])
  },

  /**
   * Opções à venda. Com `travar`, segura as linhas até o fim da transação; a ordem fixa por
   * id evita que dois pedidos com os mesmos itens esperem um pelo outro.
   */
  aVenda(c: Consulta, empresaId: number, skus: string[], travar: boolean): Promise<VariacaoVenda[]> {
    return c.consultar<VariacaoVenda>(
      `SELECT v.id, v.sku, v.cor, v.tamanho, v.estoque, p.id AS "produtoId", p.slug, p.nome,
              p.preco_centavos AS "precoCentavos", p.cores
       FROM variacoes v JOIN produtos p ON p.empresa_id = v.empresa_id AND p.id = v.produto_id
       WHERE v.empresa_id = $1 AND v.sku = ANY($2::text[]) AND p.ativo
       ORDER BY v.id ${travar ? 'FOR UPDATE OF v' : ''}`,
      [empresaId, skus],
    )
  },

  async baixarEstoque(c: Consulta, empresaId: number, itens: { id: number; quantidade: number }[]): Promise<void> {
    await c.consultar(
      `UPDATE variacoes v SET estoque = v.estoque - n.quantidade
       FROM unnest($2::int[], $3::int[]) AS n (id, quantidade) WHERE v.empresa_id = $1 AND v.id = n.id`,
      [empresaId, itens.map((i) => i.id), itens.map((i) => i.quantidade)],
    )
  },

  /** Devolve as peças de um pedido cancelado. Opção apagada do catálogo não volta. */
  async devolverEstoque(c: Consulta, empresaId: number, pedidoId: number): Promise<void> {
    await c.consultar(
      `SELECT v.id FROM variacoes v JOIN itens_pedido i ON i.empresa_id = v.empresa_id AND i.variacao_id = v.id
       WHERE i.empresa_id = $1 AND i.pedido_id = $2 ORDER BY v.id FOR UPDATE OF v`,
      [empresaId, pedidoId],
    )
    await c.consultar(
      `UPDATE variacoes v SET estoque = v.estoque + i.quantidade
       FROM itens_pedido i WHERE i.empresa_id = $1 AND i.pedido_id = $2 AND v.empresa_id = $1 AND v.id = i.variacao_id`,
      [empresaId, pedidoId],
    )
  },
}
