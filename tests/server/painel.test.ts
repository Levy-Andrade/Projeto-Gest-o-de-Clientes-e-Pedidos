import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { gerarExemplos } from '../../compartilhado/exemplos.js'
import { calcularResumo } from '../../compartilhado/resumo.js'
import type { Cliente, ClienteDetalhe, Lista, Pedido, Produto, Resumo, ResultadoExclusao } from '../../compartilhado/tipos.js'
import { catalogo } from '../../server/catalogo.js'
import type { Api } from './apoio.js'
import { HOJE, montarApi } from './apoio.js'

let api: Api
let token: string
const ver = async <T>(caminho: string, t = token) => (await api.chamar<T>('GET', caminho, undefined, { token: t })).dados

beforeAll(async () => {
  api = await montarApi()
  token = await api.entrarPainel()
})
afterAll(() => api.encerrar())

const semIds = (r: Resumo) => ({ ...r, ultimosPedidos: r.ultimosPedidos.map((p) => p.codigo) })

describe('resumo', () => {
  it.each([7, 30, 90] as const)('em %i dias bate com a conta feita em memória', async (dias) => {
    const { clientes, pedidos } = gerarExemplos({ catalogo, hoje: HOJE })
    const esperado = calcularResumo({ clientes, pedidos, produtos: catalogo, dias, hoje: HOJE })
    expect(semIds(await ver<Resumo>(`/painel/resumo?dias=${dias}`))).toEqual(semIds(esperado))
  })

  it('recusa outro período', async () => {
    expect((await api.chamar('GET', '/painel/resumo?dias=15', undefined, { token })).status).toBe(422)
  })
})

describe('listas', () => {
  it('devolve os pedidos de exemplo iguais aos gerados', async () => {
    const { pedidos } = gerarExemplos({ catalogo, hoje: HOJE })
    const lista = await ver<Lista<Pedido>>('/pedidos?porPagina=200&ordem=criadoEm')
    expect(lista.itens).toEqual(pedidos)
  })

  it('pagina, ordena e filtra pedidos', async () => {
    const lista = await ver<Lista<Pedido>>('/pedidos?porPagina=7&pagina=2&ordem=-total')
    expect(lista).toMatchObject({ pagina: 2, porPagina: 7, total: 60, paginas: 9 })
    expect(lista.itens.map((p) => p.total)).toEqual(lista.itens.map((p) => p.total).sort((a, b) => b - a))
    const abertos = await ver<Lista<Pedido>>('/pedidos?status=Pendente,Pago&porPagina=200')
    expect(new Set(abertos.itens.map((p) => p.status))).toEqual(new Set(['Pendente', 'Pago']))
    const doCliente = await ver<Lista<Pedido>>('/pedidos?clienteId=2&origem=loja&porPagina=200')
    expect(doCliente.itens.every((p) => p.clienteId === 2 && p.origem === 'loja')).toBe(true)
    const codigo = lista.itens[0]?.codigo ?? ''
    expect((await ver<Lista<Pedido>>(`/pedidos?busca=${codigo.toLowerCase()}`)).itens).toHaveLength(1)
    const dia = await ver<Lista<Pedido>>('/pedidos?de=2026-07-06&ate=2026-07-06&porPagina=200')
    expect(dia.total).toBeGreaterThan(0)
    expect(dia.itens.every((p) => p.criadoEm >= '2026-07-06T03:00' && p.criadoEm < '2026-07-07T03:00')).toBe(true)
    for (const ruim of ['status=Nada', 'ordem=senha_hash', 'pagina=0', 'porPagina=500', 'de=ontem', 'clienteId=x']) {
      expect((await api.chamar('GET', `/pedidos?${ruim}`, undefined, { token })).status).toBe(422)
    }
  })

  it('busca clientes sem ligar para acento e sem interpretar curingas', async () => {
    expect((await ver<Lista<Cliente>>('/clientes?busca=PATRICIA')).itens.map((c) => c.nome)).toEqual(['Patrícia Moura'])
    expect((await ver<Lista<Cliente>>('/clientes?busca=goiania')).total).toBe(1)
    expect((await ver<Lista<Cliente>>('/clientes?busca=%25')).total).toBe(0)
    expect((await ver<Lista<Cliente>>(`/clientes?busca=${encodeURIComponent("' OR '1'='1")}`)).total).toBe(0)
    const porGasto = await ver<Lista<Cliente>>('/clientes?ordem=-totalGasto')
    expect(porGasto.itens.map((c) => c.totalGasto)).toEqual(porGasto.itens.map((c) => c.totalGasto).sort((a, b) => b - a))
  })

  it('filtra produtos por categoria e estoque baixo', async () => {
    const baixo = await ver<Lista<Produto>>('/produtos?estoque=baixo&porPagina=200')
    expect(baixo.total).toBeGreaterThan(0)
    expect(baixo.itens.every((p) => p.variacoes.some((v) => v.estoque <= 3))).toBe(true)
    expect((await ver<Lista<Produto>>(`/produtos?categoria=${encodeURIComponent('Acessórios')}`)).total).toBe(2)
    expect((await ver<Lista<Produto>>('/produtos?busca=nc03-pre')).itens.map((p) => p.slug)).toEqual(['camiseta-codigo'])
    for (const campo of ['nome', '-preco', 'estoque', '-criadoEm', 'categoria']) {
      expect((await ver<Lista<Produto>>(`/produtos?ordem=${campo}`)).total).toBe(15)
    }
    for (const campo of ['codigo', '-cliente', 'total']) expect((await ver<Lista<Pedido>>(`/pedidos?ordem=${campo}`)).total).toBe(60)
    for (const campo of ['-criadoEm', 'totalPedidos', '-ultimoPedidoEm']) {
      expect((await ver<Lista<Cliente>>(`/clientes?ordem=${campo}`)).total).toBe(14)
    }
  })
})

describe('clientes', () => {
  const novo = { nome: 'Joana Teste', email: 'Joana@Exemplo.com', telefone: '21900001111', observacoes: 'Vip' }

  it('cria, edita, exclui quem não comprou e desativa quem comprou', async () => {
    const criado = await api.chamar<Cliente>('POST', '/clientes', novo, { token })
    expect([criado.status, criado.dados.email]).toEqual([201, 'joana@exemplo.com'])
    expect((await api.chamar('POST', '/clientes', novo, { token })).status).toBe(409)
    const editado = await api.chamar<Cliente>('PUT', `/clientes/${criado.dados.id}`, { nome: 'Joana T.', email: novo.email, telefone: novo.telefone }, { token })
    expect(editado.dados).toMatchObject({ nome: 'Joana T.', observacoes: 'Vip', ativo: true })
    const fora = await api.chamar<ResultadoExclusao>('DELETE', `/clientes/${criado.dados.id}`, undefined, { token })
    expect(fora.dados.situacao).toBe('excluido')
    expect((await api.chamar('GET', `/clientes/${criado.dados.id}`, undefined, { token })).status).toBe(404)

    const comPedidos = await api.chamar<ResultadoExclusao>('DELETE', '/clientes/3', undefined, { token })
    expect(comPedidos.dados.situacao).toBe('desativado')
    const detalhe = await ver<ClienteDetalhe>('/clientes/3')
    expect(detalhe.ativo).toBe(false)
    expect(detalhe.pedidos).toHaveLength(detalhe.totalPedidos)
    const { nome, email, telefone } = detalhe
    expect((await api.chamar<Cliente>('PUT', '/clientes/3', { nome, email, telefone, ativo: true }, { token })).dados.ativo).toBe(true)
  })

  it('trata id estranho como inexistente', async () => {
    for (const id of ['0', 'abc', '99999999999', '1;DROP']) {
      expect((await api.chamar('GET', `/clientes/${id}`, undefined, { token })).status).toBe(404)
    }
  })
})

describe('produtos', () => {
  const novo = {
    nome: 'Bolo de Cenoura', categoria: 'Bolos', preco: 45.5, cores: [{ nome: 'Chocolate' }, { id: 'limao', nome: 'Limão', hex: '#aacc00' }],
    tamanhos: ['Fatia', 'Inteiro'],
    variacoes: [
      { cor: 'chocolate', tamanho: 'Fatia', estoque: 5 }, { cor: 'chocolate', tamanho: 'Inteiro', estoque: 1, sku: '' },
      { cor: 'limao', tamanho: 'Fatia', estoque: 0, sku: 'bolo-lim' },
    ],
  }

  it('cria com SKU e endereço automáticos, sem repetir', async () => {
    const a = await api.chamar<Produto>('POST', '/produtos', novo, { token })
    expect(a.status).toBe(201)
    expect(a.dados).toMatchObject({ slug: 'bolo-de-cenoura', ativo: true, preco: 45.5 })
    expect(a.dados.cores[0]).toEqual({ id: 'chocolate', nome: 'Chocolate', hex: '#8a8494', imagens: [] })
    expect(a.dados.variacoes.map((v) => v.sku)).toEqual([`P${a.dados.id}-CHOCOL-FATIA`, `P${a.dados.id}-CHOCOL-INTEIR`, 'BOLO-LIM'])
    const repetido = await api.chamar('POST', '/produtos', novo, { token })
    expect([repetido.status, repetido.erros[0]?.campo]).toEqual([409, 'variacoes'])
    const b = await api.chamar<Produto>('POST', '/produtos', { ...novo, variacoes: novo.variacoes.slice(0, 1) }, { token })
    expect(b.dados.slug).toBe('bolo-de-cenoura-2')

    const sku = a.dados.variacoes[0]?.sku
    const editado = await api.chamar<Produto>('PUT', `/produtos/${a.dados.id}`, {
      ...novo, preco: 50, precoAntigo: 60, tamanhos: ['Fatia'], variacoes: [{ cor: 'chocolate', tamanho: 'Fatia', estoque: 9 }],
    }, { token })
    expect(editado.dados.variacoes).toEqual([{ sku, cor: 'chocolate', tamanho: 'Fatia', estoque: 9 }])
    expect((await api.chamar<ResultadoExclusao>('DELETE', `/produtos/${b.dados.id}`, undefined, { token })).dados.situacao).toBe('excluido')
  })

  it('confere os campos', async () => {
    const campo = async (mudanca: object) => (await api.chamar('POST', '/produtos', { ...novo, ...mudanca }, { token })).erros[0]?.campo
    expect(await campo({ preco: -1 })).toBe('preco')
    expect(await campo({ preco: 10.999 })).toBe('preco')
    expect(await campo({ precoAntigo: 10 })).toBe('precoAntigo')
    expect(await campo({ variacoes: [{ cor: 'azul', tamanho: 'Fatia', estoque: 1 }] })).toBe('variacoes.0.cor')
    expect(await campo({ variacoes: [{ cor: 'limao', tamanho: 'Fatia', estoque: -1 }] })).toBe('variacoes.0.estoque')
    expect(await campo({ cores: [{ nome: 'A', imagens: ['javascript:alert(1)'] }] })).toBe('cores.0.imagens.0')
  })

  it('acerta o estoque e desativa produto já vendido', async () => {
    const r = await api.chamar<Produto>('PATCH', '/produtos/estoque', { sku: 'nc02-pre-gg', estoque: 4 }, { token })
    expect(r.dados.variacoes.find((v) => v.sku === 'NC02-PRE-GG')?.estoque).toBe(4)
    expect((await api.chamar('PATCH', '/produtos/estoque', { sku: 'NAO-EXISTE', estoque: 4 }, { token })).status).toBe(404)
    const fora = await api.chamar<ResultadoExclusao>('DELETE', '/produtos/1', undefined, { token })
    expect(fora.dados.situacao).toBe('desativado')
    expect((await api.chamar('GET', '/loja/produtos/camiseta-essencial')).status).toBe(404)
    expect((await ver<Produto>('/produtos/1')).ativo).toBe(false)
  })
})

describe('isolamento entre empresas', () => {
  it('uma empresa nova começa vazia e não alcança nada da outra', async () => {
    const outra = await api.novaEmpresa('Doceria')
    for (const lista of ['clientes', 'produtos', 'pedidos']) expect((await ver<Lista<unknown>>(`/${lista}`, outra)).total).toBe(0)
    const resumo = await ver<Resumo>('/painel/resumo?dias=30', outra)
    expect(resumo).toMatchObject({ faturamento: 0, pedidos: 0, ultimosPedidos: [], estoqueBaixo: [], porCategoria: [] })
    expect(await ver<unknown[]>('/equipe', outra)).toHaveLength(1)

    const cliente = { nome: 'Invasor', email: 'invasor@exemplo.com', telefone: '11900000000' }
    const produto = {
      nome: 'Invasor', categoria: 'Xx', preco: 1, cores: [{ nome: 'U' }], tamanhos: ['U'], variacoes: [{ cor: 'u', tamanho: 'U', estoque: 1 }],
    }
    const tentativas: [string, string, unknown?][] = [
      ['GET', '/clientes/1'], ['PUT', '/clientes/1', cliente], ['DELETE', '/clientes/1'],
      ['GET', '/produtos/2'], ['PUT', '/produtos/2', produto], ['DELETE', '/produtos/2'],
      ['PATCH', '/produtos/estoque', { sku: 'NC03-PRE-M', estoque: 0 }],
      ['GET', '/pedidos/1'], ['PATCH', '/pedidos/60/status', { status: 'Cancelado' }],
    ]
    for (const [metodo, caminho, corpo] of tentativas) {
      expect([caminho, (await api.chamar(metodo, caminho, corpo, { token: outra })).status]).toEqual([caminho, 404])
    }

    const meu = (await api.chamar<Cliente>('POST', '/clientes', { ...cliente, email: 'cliente@exemplo.com' }, { token: outra })).dados
    const comCliente1 = await api.chamar('POST', '/pedidos', { clienteId: 1, itens: [{ sku: 'NC03-PRE-M', quantidade: 1 }], pagamento: 'pix' }, { token: outra })
    expect(comCliente1.erros[0]?.campo).toBe('clienteId')
    const comSkuAlheio = await api.chamar('POST', '/pedidos', { clienteId: meu.id, itens: [{ sku: 'NC03-PRE-M', quantidade: 1 }], pagamento: 'pix' }, { token: outra })
    expect(comSkuAlheio.status).toBe(409)
    expect((await ver<Cliente>('/clientes/1')).nome).toBe('Marina Alves')
  })

  it('o próprio banco recusa ligar registros de empresas diferentes', async () => {
    await expect(
      api.banco.consultar(
        `INSERT INTO variacoes (empresa_id, produto_id, sku, cor, tamanho, posicao, estoque) VALUES (2, 2, 'ROUBO-1', 'a', 'b', 1, 1)`,
      ),
    ).rejects.toMatchObject({ code: '23503' })
    await expect(api.banco.consultar('UPDATE variacoes SET estoque = -1 WHERE id = 1')).rejects.toMatchObject({ code: '23514' })
  })
})
