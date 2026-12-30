import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Calculo, Cliente, Pedido, Produto } from '../../compartilhado/tipos.js'
import type { Api } from './apoio.js'
import { compra, montarApi } from './apoio.js'

let api: Api
let token: string
let painel: string
let sequencia = 0
const chave = () => `teste-chave-${++sequencia}`
const comprar = (corpo: unknown, opcoes: { token?: string; chave?: string } = {}) =>
  api.chamar<Pedido>('POST', '/loja/pedidos', corpo, { token: opcoes.token ?? token, chave: opcoes.chave ?? chave() })
const mudar = (id: number, status: string) => api.chamar<Pedido>('PATCH', `/pedidos/${id}/status`, { status }, { token: painel })

beforeAll(async () => {
  api = await montarApi()
  token = await api.entrarLoja()
  painel = await api.entrarPainel()
})
afterAll(() => api.encerrar())

describe('vitrine e cálculo', () => {
  it('mostra os produtos ativos no formato combinado', async () => {
    const r = await api.chamar<Produto[]>('GET', '/loja/produtos')
    expect(r.dados).toHaveLength(15)
    const um = await api.chamar<Produto>('GET', '/loja/produtos/camiseta-treino')
    expect(um.dados).toMatchObject({ nome: 'Camiseta Treino', preco: 119.9, precoAntigo: 139.9, selo: 'OFERTA' })
    expect(um.dados.variacoes[0]).toEqual({ sku: 'NC04-GRA-P', cor: 'grafite', tamanho: 'P', estoque: expect.any(Number) as number })
    expect((await api.chamar('GET', '/loja/produtos/nao-existe')).status).toBe(404)
  })

  it('calcula com avisos em vez de erro', async () => {
    const r = await api.chamar<Calculo>('POST', '/loja/calcular', {
      itens: [{ sku: 'NC01-ROX-GG', quantidade: 5 }, { sku: 'NC02-PRE-GG', quantidade: 1 }, { sku: 'SUMIU-1', quantidade: 1 }],
      cupom: 'INVENTADO', pagamento: 'cartao',
    })
    expect(r.status).toBe(200)
    expect(r.dados).toMatchObject({ subtotal: 179.8, desconto: 0, frete: 24.9, total: 204.7 })
    expect(r.dados.avisos).toHaveLength(4)
    expect(r.dados.avisos[0]).toBe('Restam só 2 unidades de Camiseta Essencial (Roxo, GG).')
  })
})

describe('compra', () => {
  it('usa o preço do banco e ignora valores enviados', async () => {
    const antes = await api.estoqueDe('NC05-PRE-M')
    const r = await comprar(compra('NC05-PRE-M', 2, { total: 0.01, cupom: 'primeira10', itens: [{ sku: 'NC05-PRE-M', quantidade: 2, preco: 0.01 }] }))
    expect(r.status).toBe(201)
    // 299,80 com 10% fica abaixo de 299: paga frete.
    expect(r.dados).toMatchObject({
      subtotal: 299.8, desconto: 29.98, descontoPix: 13.49, frete: 24.9, total: 281.23, cupom: 'PRIMEIRA10', status: 'Pendente', origem: 'loja',
      pagamento: { forma: 'pix', situacao: 'aguardando', provedor: 'demonstracao' },
    })
    expect(r.dados.pagamento.pixCopiaECola).toMatch(/DEMONSTRACAO/)
    expect(r.dados.itens[0]).toMatchObject({ nome: 'Oversized Gravidade', cor: 'Preto', precoUnitario: 149.9, total: 299.8 })
    expect(await api.estoqueDe('NC05-PRE-M')).toBe((antes ?? 0) - 2)
  })

  it('dá frete grátis no limite, sem contar o desconto do Pix', async () => {
    const r = await comprar(compra('NC05-PRE-G', 2))
    expect(r.dados).toMatchObject({ subtotal: 299.8, descontoPix: 14.99, frete: 0, total: 284.81 })
  })

  it('recusa cupom falso, item repetido, quantidade absurda e endereço incompleto', async () => {
    expect((await comprar(compra('NC01-PRE-M', 1, { cupom: 'GRATIS100' }))).erros[0]?.campo).toBe('cupom')
    const repetido = await comprar(compra('NC01-PRE-M', 1, { itens: [{ sku: 'NC01-PRE-M', quantidade: 1 }, { sku: 'NC01-PRE-M', quantidade: 1 }] }))
    expect(repetido.erros[0]?.campo).toBe('itens.1.sku')
    for (const q of [0, -3, 1.5, 11, '2']) {
      const r = await comprar(compra('NC01-PRE-M', q as number))
      expect([r.status, r.erros[0]?.campo]).toEqual([422, 'itens.0.quantidade'])
    }
    expect((await comprar(compra('NC01-PRE-M', 1, { endereco: { cep: '1' } }))).erros.map((e) => e.campo)).toContain('endereco.rua')
    expect((await comprar(compra("x' OR 1=1 --"))).status).toBe(409)
  })

  it('não vende o que acabou nem deixa pedido pela metade', async () => {
    const antes = await api.estoqueDe('NC01-PRE-P')
    const r = await comprar(compra('', 1, { itens: [{ sku: 'NC01-PRE-P', quantidade: 1 }, { sku: 'NC02-PRE-GG', quantidade: 1 }] }))
    expect(r.status).toBe(409)
    expect(r.erros).toEqual([{ campo: 'itens.1.quantidade', mensagem: 'Camiseta Órbita (Preto, GG) esgotou.' }])
    expect(await api.estoqueDe('NC01-PRE-P')).toBe(antes)
  })

  it('vende a última peça uma vez só', async () => {
    await api.chamar('PATCH', '/produtos/estoque', { sku: 'NC13-PRE-P', estoque: 1 }, { token: painel })
    const pessoas = await Promise.all(Array.from({ length: 6 }, (_, n) => api.novoCliente(`disputa${n}`)))
    const respostas = await Promise.all(pessoas.map((p) => comprar(compra('NC13-PRE-P'), { token: p.token })))
    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409])
    expect(await api.estoqueDe('NC13-PRE-P')).toBe(0)
  })

  it('não trava quando dois pedidos têm os mesmos itens em ordem trocada', async () => {
    const [a, b] = [{ sku: 'NC08-PRE-M', quantidade: 1 }, { sku: 'NC12-PRE-M', quantidade: 1 }]
    const pessoas = await Promise.all(Array.from({ length: 8 }, (_, n) => api.novoCliente(`cruzado${n}`)))
    const r = await Promise.all(pessoas.map((p, n) => comprar(compra('', 1, { itens: n % 2 ? [a, b] : [b, a] }), { token: p.token })))
    expect(r.every((x) => x.status === 201)).toBe(true)
  })
})

describe('idempotência', () => {
  it('gera um pedido só, mesmo com envios simultâneos', async () => {
    const antes = await api.estoqueDe('NC03-PRE-M')
    const unica = chave()
    const r = await Promise.all(Array.from({ length: 5 }, () => comprar(compra('NC03-PRE-M'), { chave: unica })))
    expect(new Set(r.map((x) => x.dados.codigo)).size).toBe(1)
    expect(r.map((x) => x.status).sort()).toEqual([200, 200, 200, 200, 201])
    expect(await api.estoqueDe('NC03-PRE-M')).toBe((antes ?? 0) - 1)
  })

  it('recusa a mesma chave com outra sacola e separa por cliente', async () => {
    const unica = chave()
    const primeiro = await comprar(compra('NC03-PRE-G'), { chave: unica })
    expect((await comprar(compra('NC03-PRE-G', 2), { chave: unica })).status).toBe(409)
    const outra = await api.novoCliente('outrachave')
    const segundo = await comprar(compra('NC03-PRE-G'), { chave: unica, token: outra.token })
    expect(segundo.status).toBe(201)
    expect(segundo.dados.codigo).not.toBe(primeiro.dados.codigo)
  })

  it('exige a chave', async () => {
    expect((await api.chamar('POST', '/loja/pedidos', compra('NC01-PRE-M'), { token })).status).toBe(400)
  })
})

describe('privacidade entre clientes', () => {
  it('não mostra nem altera pedido de outra pessoa', async () => {
    const { dados } = await comprar(compra('NC07-ARE-M'))
    const outra = await api.novoCliente('vizinha')
    for (const [metodo, sufixo, corpo] of [['GET', '', undefined], ['POST', '/simular-pagamento', { resultado: 'aprovado' }]] as const) {
      expect((await api.chamar(metodo, `/loja/pedidos/${dados.codigo}${sufixo}`, corpo, { token: outra.token })).status).toBe(404)
    }
    expect((await api.chamar<Pedido[]>('GET', '/loja/pedidos', undefined, { token: outra.token })).dados).toEqual([])
    expect((await api.chamar<Pedido>('GET', `/loja/pedidos/${dados.codigo}`, undefined, { token })).dados.codigo).toBe(dados.codigo)
    expect((await api.chamar('GET', '/loja/pedidos')).status).toBe(401)
  })
})

describe('pagamento simulado', () => {
  it('aceita recusa, nova tentativa e aprovação', async () => {
    const { dados } = await comprar(compra('NC09-GRA-M', 1, { pagamento: 'boleto' }))
    expect(dados.pagamento.boletoLinha).toMatch(/^00000\.00000/)
    const simular = (resultado: string) =>
      api.chamar<Pedido>('POST', `/loja/pedidos/${dados.codigo}/simular-pagamento`, { resultado }, { token })
    expect((await simular('recusado')).dados).toMatchObject({ status: 'Pendente', pagamento: { situacao: 'recusado' } })
    const pago = await simular('aprovado')
    expect(pago.dados).toMatchObject({ status: 'Pago', pagamento: { situacao: 'aprovado' } })
    expect(pago.dados.historico.map((h) => [h.status, h.por])).toEqual([['Pendente', 'Loja'], ['Pago', 'Pagamento']])
    expect((await simular('aprovado')).status).toBe(409)
    expect((await api.chamar('POST', '/pagamentos/aviso?data.id=1&type=payment', {})).status).toBe(404)
  })
})

describe('status no painel', () => {
  it('avança um passo por vez, sem pular nem voltar', async () => {
    const { id } = (await comprar(compra('NC06-PRE-M'))).dados
    expect((await mudar(id, 'Enviado')).status).toBe(409)
    for (const s of ['Pago', 'Separacao', 'Enviado']) expect((await mudar(id, s)).dados.status).toBe(s)
    expect((await mudar(id, 'Cancelado')).status).toBe(409)
    expect((await mudar(id, 'Pago')).status).toBe(409)
    const fim = await mudar(id, 'Entregue')
    expect(fim.dados.historico).toHaveLength(5)
    expect(fim.dados.historico.at(-1)?.por).toBe('Equipe Núcleo')
    expect((await mudar(id, 'Inventado')).status).toBe(422)
    const visto = await api.chamar<Pedido>('GET', `/loja/pedidos/${fim.dados.codigo}`, undefined, { token })
    expect(new Set(visto.dados.historico.map((h) => h.por))).toEqual(new Set(['Loja']))
  })

  it('devolve o estoque ao cancelar, uma vez só', async () => {
    const antes = await api.estoqueDe('NC06-PRE-G')
    const { id } = (await comprar(compra('NC06-PRE-G', 3))).dados
    await mudar(id, 'Pago')
    const r = await Promise.all([mudar(id, 'Cancelado'), mudar(id, 'Cancelado')])
    expect(r.map((x) => x.status).sort()).toEqual([200, 409])
    expect(await api.estoqueDe('NC06-PRE-G')).toBe(antes)
    expect((await api.chamar<Pedido>('GET', `/pedidos/${id}`, undefined, { token: painel })).dados.pagamento.situacao).toBe('estornado')
  })
})

describe('pedido criado no painel', () => {
  it('usa o endereço do cadastro e as mesmas regras', async () => {
    const r = await api.chamar<Pedido>('POST', '/pedidos', {
      clienteId: 2, itens: [{ sku: 'NC14-ARE-U', quantidade: 1 }], pagamento: 'cartao', observacoes: 'Balcão',
    }, { token: painel })
    expect(r.status).toBe(201)
    expect(r.dados).toMatchObject({ origem: 'painel', total: 84.8, observacoes: 'Balcão', cliente: { nome: 'Rafael Nogueira' }, endereco: { uf: 'RJ' } })
    const semCliente = await api.chamar('POST', '/pedidos', { clienteId: 9999, itens: [{ sku: 'NC14-ARE-U', quantidade: 1 }], pagamento: 'pix' }, { token: painel })
    expect(semCliente.erros[0]?.campo).toBe('clienteId')
  })

  it('soma os números do cliente', async () => {
    const { token: t, cliente } = await api.novoCliente('contas')
    const { id, total } = (await comprar(compra('NC15-PRE-U'), { token: t })).dados
    const ver = async () => (await api.chamar<Cliente>('GET', `/clientes/${cliente.id}`, undefined, { token: painel })).dados
    expect(await ver()).toMatchObject({ totalPedidos: 1, totalGasto: 0, endereco: { cidade: 'São Paulo' } })
    await mudar(id, 'Pago')
    expect(await ver()).toMatchObject({ totalPedidos: 1, totalGasto: total })
  })
})
