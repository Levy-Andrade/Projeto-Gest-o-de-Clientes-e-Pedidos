import { gerarSlug } from '../../compartilhado/regras.js'
import type { Produto, ResultadoExclusao, Variacao } from '../../compartilhado/tipos.js'
import type { Consulta } from '../banco/tipos.js'
import type { Contexto } from '../contexto.js'
import { erroNoCampo, naoEncontrado, restricaoUnicaViolada } from '../erros.js'
import { produtos } from '../repositorios/produtos.js'
import type { ProdutoValidado } from '../validacao.js'

async function skuUnico<T>(fazer: () => Promise<T>): Promise<T> {
  try {
    return await fazer()
  } catch (erro) {
    const restricao = restricaoUnicaViolada(erro)
    if (restricao === 'variacoes_sku_unico') throw erroNoCampo(409, 'variacoes', 'Um dos SKUs já é usado em outro produto.')
    if (restricao === 'produtos_slug_unico') throw erroNoCampo(409, 'nome', 'Outro produto com este nome acabou de ser criado. Tente de novo.')
    throw erro
  }
}

export async function verProduto(ctx: Contexto, empresaId: number, id: number): Promise<Produto> {
  const produto = await produtos.buscar(ctx.banco, empresaId, id)
  if (!produto) throw naoEncontrado('Este produto')
  return produto
}

const sigla = (texto: string, tamanho: number) =>
  gerarSlug(texto).replaceAll('-', '').toUpperCase().slice(0, tamanho) || 'U'

/** Completa os SKUs que vieram vazios, mantendo o que a opção já tinha. */
async function completarSkus(tx: Consulta, empresaId: number, id: number, d: ProdutoValidado): Promise<Variacao[]> {
  const atuais = (await produtos.buscar(tx, empresaId, id))?.variacoes ?? []
  const prefixo = `P${id}-`
  const usados = await produtos.skusEmUso(tx, empresaId, prefixo)
  for (const v of d.variacoes) if (v.sku) usados.add(v.sku)
  return d.variacoes.map((v) => {
    let sku = v.sku ?? atuais.find((a) => a.cor === v.cor && a.tamanho === v.tamanho)?.sku
    if (!sku) {
      const base = `${prefixo}${sigla(v.cor, 6)}-${sigla(v.tamanho, 6)}`
      sku = base
      for (let n = 2; usados.has(sku); n++) sku = `${base}-${n}`
      usados.add(sku)
    }
    return { sku, cor: v.cor, tamanho: v.tamanho, estoque: v.estoque }
  })
}

export async function criarProduto(ctx: Contexto, empresaId: number, d: ProdutoValidado): Promise<Produto> {
  const id = await skuUnico(() =>
    ctx.banco.transacao(async (tx) => {
      const base = gerarSlug(d.nome) || 'produto'
      const usados = await produtos.slugsParecidos(tx, empresaId, base)
      let slug = base
      for (let n = 2; usados.has(slug); n++) slug = `${base}-${n}`
      const novo = await produtos.inserir(tx, empresaId, slug, d)
      await produtos.gravarVariacoes(tx, empresaId, novo, await completarSkus(tx, empresaId, novo, d))
      return novo
    }),
  )
  return verProduto(ctx, empresaId, id)
}

/** O slug não muda junto com o nome, para links já divulgados continuarem valendo. */
export async function atualizarProduto(ctx: Contexto, empresaId: number, id: number, d: ProdutoValidado): Promise<Produto> {
  await skuUnico(() =>
    ctx.banco.transacao(async (tx) => {
      const atual = await produtos.travar(tx, empresaId, id)
      if (!atual) throw naoEncontrado('Este produto')
      await produtos.atualizar(tx, empresaId, id, { ...d, ativo: d.ativo ?? atual.ativo })
      await produtos.gravarVariacoes(tx, empresaId, id, await completarSkus(tx, empresaId, id, d))
    }),
  )
  return verProduto(ctx, empresaId, id)
}

export async function definirEstoque(ctx: Contexto, empresaId: number, sku: string, estoque: number): Promise<Produto> {
  const id = await produtos.definirEstoque(ctx.banco, empresaId, sku, estoque)
  if (id === null) throw naoEncontrado('Este SKU')
  return verProduto(ctx, empresaId, id)
}

/** Produto já vendido é desativado, para os pedidos antigos continuarem completos. */
export function excluirProduto(ctx: Contexto, empresaId: number, id: number): Promise<ResultadoExclusao> {
  return ctx.banco.transacao(async (tx) => {
    if (!(await produtos.travar(tx, empresaId, id))) throw naoEncontrado('Este produto')
    const vendido = await produtos.foiVendido(tx, empresaId, id)
    if (vendido) await produtos.desativar(tx, empresaId, id)
    else await produtos.excluir(tx, empresaId, id)
    return { id, situacao: vendido ? 'desativado' : 'excluido' }
  })
}
