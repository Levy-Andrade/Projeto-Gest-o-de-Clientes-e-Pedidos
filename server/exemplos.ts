import { gerarExemplos } from '../compartilhado/exemplos.js'
import { paraCentavos } from '../compartilhado/regras.js'
import type { Produto } from '../compartilhado/tipos.js'
import type { Banco } from './banco/tipos.js'
import { EMPRESA_LOJA } from './contexto.js'
import { pedidos } from './repositorios/pedidos.js'
import { gerarHash } from './seguranca/senhas.js'

export const CONTAS_DEMONSTRACAO = {
  senha: 'nucleo123',
  painel: [
    { nome: 'Equipe Núcleo', email: 'demo@nucleo.com', perfil: 'Administrador' },
    { nome: 'Operação Núcleo', email: 'operador@nucleo.com', perfil: 'Operador' },
  ],
  loja: 'cliente@exemplo.com',
} as const

/**
 * Preenche a empresa Núcleo com catálogo, clientes, pedidos e contas de demonstração.
 * Não mexe em banco que já tem produtos: devolve false e não grava nada.
 */
export async function semearExemplos(banco: Banco, catalogo: Produto[], hoje: Date): Promise<boolean> {
  const { clientes, pedidos: exemplos } = gerarExemplos({ catalogo, hoje })
  const senhaHash = await gerarHash(CONTAS_DEMONSTRACAO.senha)

  return banco.transacao(async (tx) => {
    await tx.consultar('SELECT id FROM empresas WHERE id = $1 FOR UPDATE', [EMPRESA_LOJA])
    const [uso] = await tx.consultar<{ ocupado: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM produtos WHERE empresa_id = $1) OR EXISTS (SELECT 1 FROM clientes WHERE empresa_id = $1)
              OR EXISTS (SELECT 1 FROM usuarios WHERE empresa_id = $1) AS ocupado`,
      [EMPRESA_LOJA],
    )
    if (uso?.ocupado) return false

    for (const u of CONTAS_DEMONSTRACAO.painel) {
      await tx.consultar('INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil) VALUES ($1, $2, $3, $4, $5)', [
        EMPRESA_LOJA, u.nome, u.email, senhaHash, u.perfil,
      ])
    }

    // Os ids do banco podem não ser os do catálogo se outra empresa já cadastrou algo.
    const produtoId = new Map<number, number>()
    const variacaoId = new Map<string, number>()
    for (const p of catalogo) {
      const [novo] = await tx.consultar<{ id: number }>(
        `INSERT INTO produtos (empresa_id, slug, nome, categoria, preco_centavos, preco_antigo_centavos, selo, descricao,
                               composicao, modelagem, cores, tamanhos, ativo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
        [
          EMPRESA_LOJA, p.slug, p.nome, p.categoria, paraCentavos(p.preco), p.precoAntigo === null ? null : paraCentavos(p.precoAntigo),
          p.selo, p.descricao, p.composicao, p.modelagem, JSON.stringify(p.cores), p.tamanhos, p.ativo,
        ],
      )
      const id = (novo as { id: number }).id
      produtoId.set(p.id, id)
      const variacoes = await tx.consultar<{ id: number; sku: string }>(
        `INSERT INTO variacoes (empresa_id, produto_id, sku, cor, tamanho, estoque, posicao)
         SELECT $1, $2, n.* FROM unnest($3::text[], $4::text[], $5::text[], $6::int[]) WITH ORDINALITY AS n RETURNING id, sku`,
        [
          EMPRESA_LOJA, id, p.variacoes.map((v) => v.sku), p.variacoes.map((v) => v.cor), p.variacoes.map((v) => v.tamanho),
          p.variacoes.map((v) => v.estoque),
        ],
      )
      for (const v of variacoes) variacaoId.set(v.sku, v.id)
    }

    const clienteId = new Map<number, number>()
    for (const c of clientes) {
      const [novo] = await tx.consultar<{ id: number }>(
        `INSERT INTO clientes (empresa_id, nome, email, telefone, endereco, observacoes, senha_hash, criado_em)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          EMPRESA_LOJA, c.nome, c.email, c.telefone, JSON.stringify(c.endereco), c.observacoes,
          c.email === CONTAS_DEMONSTRACAO.loja ? senhaHash : null, c.criadoEm,
        ],
      )
      clienteId.set(c.id, (novo as { id: number }).id)
    }

    for (const p of exemplos) {
      await pedidos.inserir(tx, {
        empresaId: EMPRESA_LOJA,
        codigo: p.codigo,
        origem: p.origem,
        cliente: { id: clienteId.get(p.clienteId) as number, ...p.cliente },
        endereco: p.endereco,
        itens: p.itens.map((i) => ({
          ...i, produtoId: produtoId.get(i.produtoId) as number, variacaoId: variacaoId.get(i.sku) ?? null,
          precoCentavos: paraCentavos(i.precoUnitario),
        })),
        totais: {
          subtotal: paraCentavos(p.subtotal), desconto: paraCentavos(p.desconto), descontoPix: paraCentavos(p.descontoPix),
          frete: paraCentavos(p.frete), total: paraCentavos(p.total),
        },
        cupom: p.cupom,
        status: p.status,
        forma: p.pagamento.forma,
        situacao: p.pagamento.situacao,
        provedor: p.pagamento.provedor,
        pixCopiaECola: p.pagamento.pixCopiaECola ?? null,
        boletoLinha: p.pagamento.boletoLinha ?? null,
        idempotencia: null,
        observacoes: p.observacoes,
        criadoEm: new Date(p.criadoEm),
        historico: p.historico.map((e) => ({ ...e, em: new Date(e.em) })),
      })
    }
    return true
  })
}
