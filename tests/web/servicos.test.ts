import { beforeEach, describe, expect, it } from 'vitest'
import { calcularTotais, codificarPedido } from '../../compartilhado/regras.js'
import type { PedidoCompartilhado } from '../../compartilhado/tipos.js'
import { CHAVE_COPIA, CHAVE_DADOS, situacao } from '../../src/servicos/banco'
import { CONTA_OPERADOR, servicos } from '../../src/servicos'
import { entrarNaNucleo } from './abrir'

const estoqueDe = async (sku: string) => (await servicos.produtos.listar({ porPagina: 200 })).itens.flatMap((p) => p.variacoes).find((v) => v.sku === sku)?.estoque
const compartilhado = (mudar: Partial<PedidoCompartilhado> = {}): PedidoCompartilhado => ({
  codigo: 'NC-7K4PXM', criadoEm: new Date(Date.now() - 60_000).toISOString(), cliente: { nome: 'Joana Exemplo', cidade: 'Natal', uf: 'RN' },
  itens: [{ sku: 'NC01-PRE-M', quantidade: 2 }], cupom: 'PRIMEIRA10', pagamento: 'pix', pago: true, ...mudar,
})
const emBase64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')

describe('contas e armazenamento', () => {
  it('recusa senha errada e e-mail inexistente com a mesma frase', async () => {
    await expect(servicos.entrar('demo@nucleo.com', 'errada123')).rejects.toMatchObject({ status: 401, message: 'E-mail ou senha não conferem.' })
    await expect(servicos.entrar('ninguem@exemplo.com', 'errada123')).rejects.toMatchObject({ status: 401, message: 'E-mail ou senha não conferem.' })
  })

  it('não guarda a senha digitada no cadastro', async () => {
    await servicos.cadastrar({ nome: 'Ana', email: 'ana@exemplo.com', senha: 'segredo987', empresa: { nome: 'Doce Lar', segmento: 'alimentacao', vendePor: ['whatsapp'], equipe: 'so-eu' } })
    expect(JSON.stringify({ ...localStorage })).not.toContain('segredo987')
    servicos.sair()
    await servicos.entrar('ana@exemplo.com', 'segredo987')
    expect((await servicos.produtos.listar()).total).toBe(0)
  })

  it('separa os dados de cada empresa', async () => {
    await servicos.cadastrar({ nome: 'Ana', email: 'ana@exemplo.com', senha: 'segredo987', empresa: { nome: 'Doce Lar', segmento: 'alimentacao', vendePor: ['whatsapp'], equipe: 'so-eu' } })
    await expect(servicos.pedidos.abrir(1)).rejects.toMatchObject({ status: 404 })
    await expect(servicos.receberPedidoDaLoja(codificarPedido(compartilhado()))).rejects.toMatchObject({ status: 403 })
    await entrarNaNucleo()
    expect((await servicos.pedidos.listar()).total).toBe(60)
  })

  it.each(['{quebrado', '{"versao":1}', JSON.stringify({ versao: 1, contas: [], empresas: [{ id: 1, pedidos: 'x' }] })])('recupera dados estragados: %s', async (ruim) => {
    localStorage.setItem(CHAVE_DADOS, ruim)
    await entrarNaNucleo()
    expect((await servicos.pedidos.listar()).total).toBe(60)
    expect(situacao.recuperado).toBe(true)
    expect(localStorage.getItem(CHAVE_COPIA)).toBe(ruim)
    situacao.recuperado = false
  })

  it('Operador não muda a empresa nem exclui', async () => {
    await entrarNaNucleo(CONTA_OPERADOR)
    const { empresa } = await servicos.eu()
    await expect(servicos.salvarEmpresa({ ...empresa, nome: 'Outra' })).rejects.toMatchObject({ status: 403 })
    await expect(servicos.clientes.excluir(1)).rejects.toMatchObject({ status: 403 })
    await expect(servicos.produtos.excluir(1)).rejects.toMatchObject({ status: 403 })
  })
})

describe('pedidos', () => {
  beforeEach(() => entrarNaNucleo())

  it('calcula pelas regras, baixa o estoque e devolve ao cancelar', async () => {
    const antes = await estoqueDe('NC05-PRE-M')
    const p = await servicos.pedidos.criar({ clienteId: 1, itens: [{ sku: 'NC05-PRE-M', quantidade: 2 }], cupom: 'primeira10', pagamento: 'pix' })
    // 299,80 - 29,98 = 269,82; Pix 13,49; abaixo de 299, então paga frete.
    expect(p).toMatchObject({ subtotal: 299.8, desconto: 29.98, descontoPix: 13.49, frete: 24.9, total: 281.23, status: 'Pendente', cupom: 'PRIMEIRA10' })
    expect(await estoqueDe('NC05-PRE-M')).toBe((antes ?? 0) - 2)
    const c = await servicos.pedidos.mudarStatus(p.id, 'Cancelado')
    expect(c.pagamento.situacao).toBe('recusado')
    expect(await estoqueDe('NC05-PRE-M')).toBe(antes)
    await expect(servicos.pedidos.mudarStatus(p.id, 'Cancelado')).rejects.toMatchObject({ status: 409 })
    expect(await estoqueDe('NC05-PRE-M')).toBe(antes)
  })

  it('só avança um passo por vez', async () => {
    const p = await servicos.pedidos.criar({ clienteId: 1, itens: [{ sku: 'NC01-PRE-M', quantidade: 1 }], pagamento: 'boleto' })
    await expect(servicos.pedidos.mudarStatus(p.id, 'Enviado')).rejects.toMatchObject({ status: 409 })
    for (const s of ['Pago', 'Separacao', 'Enviado', 'Entregue'] as const) expect((await servicos.pedidos.mudarStatus(p.id, s)).status).toBe(s)
    await expect(servicos.pedidos.mudarStatus(p.id, 'Cancelado')).rejects.toMatchObject({ status: 409 })
  })

  it('recusa quantidade acima do estoque sem gravar nada', async () => {
    const antes = await estoqueDe('NC01-PRE-M')
    await expect(servicos.pedidos.criar({ clienteId: 1, itens: [{ sku: 'NC01-PRE-M', quantidade: 1 }, { sku: 'NC01-ROX-GG', quantidade: 3 }], pagamento: 'pix' }))
      .rejects.toMatchObject({ status: 409, erros: [{ campo: 'itens.1.quantidade' }] })
    expect(await estoqueDe('NC01-PRE-M')).toBe(antes)
  })
})

describe('pedido vindo da loja', () => {
  beforeEach(() => entrarNaNucleo())

  it('importa uma vez, com valores do catálogo do painel', async () => {
    const antes = await estoqueDe('NC01-PRE-M')
    const texto = codificarPedido(compartilhado())
    const primeira = await servicos.receberPedidoDaLoja(texto)
    expect(primeira.novo).toBe(true)
    expect(primeira.pedido).toMatchObject({ origem: 'loja', status: 'Pago', ...calcularTotais({ itens: [{ preco: 89.9, quantidade: 2 }], cupom: 'PRIMEIRA10', pagamento: 'pix' }) })
    const segunda = await servicos.receberPedidoDaLoja(texto)
    expect(segunda.novo).toBe(false)
    expect(segunda.pedido.id).toBe(primeira.pedido.id)
    expect(await estoqueDe('NC01-PRE-M')).toBe((antes ?? 0) - 2)
    expect((await servicos.pedidos.listar()).total).toBe(61)
  })

  it('cancelar devolve só o que saiu do estoque', async () => {
    await servicos.produtos.mudarEstoque('NC01-PRE-M', 1)
    const { pedido } = await servicos.receberPedidoDaLoja(codificarPedido(compartilhado()))
    expect(await estoqueDe('NC01-PRE-M')).toBe(0)
    await servicos.pedidos.mudarStatus(pedido.id, 'Cancelado')
    expect(await estoqueDe('NC01-PRE-M')).toBe(1)
  })

  it('ignora preço e total enviados no link', async () => {
    const { pedido } = await servicos.receberPedidoDaLoja(emBase64({ ...compartilhado({ cupom: null, pagamento: 'cartao' }), total: 1, subtotal: 1 }))
    expect(pedido.total).toBe(204.7)
  })

  it.each([
    ['texto solto', 'nada-a-ver'],
    ['item inexistente', emBase64(compartilhado({ itens: [{ sku: 'NC99-XXX-M', quantidade: 1 }] }))],
    ['quantidade negativa', emBase64(compartilhado({ itens: [{ sku: 'NC01-PRE-M', quantidade: -5 }] }))],
    ['cupom inventado', emBase64(compartilhado({ cupom: 'GRATIS100' }))],
    ['data no futuro', emBase64(compartilhado({ criadoEm: '2099-01-01T00:00:00.000Z' }))],
    ['data antiga demais', emBase64(compartilhado({ criadoEm: '1970-01-01T00:00:00.000Z' }))],
    ['código fora do padrão', emBase64(compartilhado({ codigo: '<img src=x>' }))],
  ])('recusa link adulterado: %s', async (_nome, texto) => {
    await expect(servicos.receberPedidoDaLoja(texto)).rejects.toMatchObject({ status: 422 })
    expect((await servicos.pedidos.listar()).total).toBe(60)
  })
})

describe('cadastros', () => {
  beforeEach(() => entrarNaNucleo())

  it('cliente com pedido é desativado; sem pedido é excluído', async () => {
    const novo = await servicos.clientes.criar({ nome: 'Nova Pessoa', email: 'nova@exemplo.com', telefone: '11900001234' })
    expect(novo.telefone).toBe('(11) 90000-1234')
    expect(await servicos.clientes.excluir(novo.id)).toEqual({ id: novo.id, situacao: 'excluido' })
    expect(await servicos.clientes.excluir(1)).toEqual({ id: 1, situacao: 'desativado' })
    await expect(servicos.pedidos.criar({ clienteId: 1, itens: [{ sku: 'NC01-PRE-M', quantidade: 1 }], pagamento: 'pix' })).rejects.toMatchObject({ status: 422 })
  })

  it('não aceita e-mail repetido nem SKU repetido', async () => {
    await expect(servicos.clientes.criar({ nome: 'Outra', email: 'CLIENTE@exemplo.com', telefone: '11900001234' })).rejects.toMatchObject({ status: 409, erros: [{ campo: 'email' }] })
    await expect(servicos.produtos.criar({ nome: 'Boné', categoria: 'Acessórios', preco: 50, cores: [{ nome: 'Preto' }], tamanhos: ['Único'], variacoes: [{ sku: 'NC01-PRE-M', cor: 'preto', tamanho: 'Único', estoque: 1 }] })).rejects.toMatchObject({ status: 409 })
  })
})
