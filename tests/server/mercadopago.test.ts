import { createHmac } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pedido } from '../../compartilhado/tipos.js'
import { criarMercadoPago } from '../../server/pagamentos/mercadopago.js'
import type { Api } from './apoio.js'
import { compra, montarApi } from './apoio.js'

// Sem chave de verdade: a rede é simulada no formato da documentação oficial.
const SEGREDO = 'segredo-de-teste'
type Pagamento = Record<string, unknown>
const pagamentos = new Map<string, Pagamento>()
const chamadas: { url: string; metodo: string; corpo: Record<string, unknown>; autorizacao: string | null }[] = []
let foraDoAr = false

const rede = (async (entrada, opcoes) => {
  const url = String(entrada)
  chamadas.push({
    url, metodo: opcoes?.method ?? 'GET', corpo: opcoes?.body ? (JSON.parse(String(opcoes.body)) as Record<string, unknown>) : {},
    autorizacao: new Headers(opcoes?.headers).get('authorization'),
  })
  if (foraDoAr) return new Response('{}', { status: 500 })
  if (url.endsWith('/checkout/preferences')) {
    return Response.json({ id: 'pref-1', init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1' }, { status: 201 })
  }
  const pagamento = pagamentos.get(url.split('/').at(-1) ?? '')
  return pagamento ? Response.json(pagamento) : new Response('{}', { status: 404 })
}) satisfies typeof fetch

let api: Api
let loja: string
let painel: string
let n = 0
const comprar = (chave = `mp-chave-${++n}`, extra: object = {}) =>
  api.chamar<Pedido>('POST', '/loja/pedidos', compra('NC07-PRE-M', 1, extra), { token: loja, chave })
const ver = async (p: Pedido) => (await api.chamar<Pedido>('GET', `/pedidos/${p.id}`, undefined, { token: painel })).dados

function avisar(id: string, mudanca: { segredo?: string; tipo?: string; assinatura?: string } = {}) {
  const ts = '1783364016'
  const v1 = createHmac('sha256', mudanca.segredo ?? SEGREDO).update(`id:${id};request-id:req-1;ts:${ts};`).digest('hex')
  return api.chamar('POST', `/pagamentos/aviso?data.id=${id}&type=${mudanca.tipo ?? 'payment'}`, { data: { id } }, {
    cabecalhos: { 'x-request-id': 'req-1', 'x-signature': mudanca.assinatura ?? `ts=${ts},v1=${v1}` },
  })
}
const pagar = (id: string, p: Pedido, mudanca: Pagamento = {}) =>
  pagamentos.set(id, { id: Number(id), status: 'approved', transaction_amount: p.total, currency_id: 'BRL', external_reference: p.codigo, ...mudanca })

beforeAll(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const config = { token: 'TOKEN-FICTICIO', segredoAviso: SEGREDO, urlLoja: 'https://loja.exemplo.com', urlApi: 'https://api.exemplo.com' }
  api = await montarApi({ provedor: criarMercadoPago(config, rede) })
  loja = await api.entrarLoja()
  painel = await api.entrarPainel()
})
beforeEach(() => {
  chamadas.length = 0
  foraDoAr = false
})
afterAll(() => api.encerrar())

describe('checkout', () => {
  it('manda só o total calculado aqui e devolve o endereço de pagamento', async () => {
    const { status, dados } = await comprar()
    expect(status).toBe(201)
    expect(dados.pagamento).toEqual({
      forma: 'pix', situacao: 'aguardando', provedor: 'mercadopago',
      checkoutUrl: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1',
    })
    expect(chamadas).toHaveLength(1)
    expect(chamadas[0]).toMatchObject({ url: 'https://api.mercadopago.com/checkout/preferences', metodo: 'POST', autorizacao: 'Bearer TOKEN-FICTICIO' })
    expect(chamadas[0]?.corpo).toMatchObject({
      items: [{ id: dados.codigo, quantity: 1, currency_id: 'BRL', unit_price: dados.total }],
      external_reference: dados.codigo,
      notification_url: 'https://api.exemplo.com/api/pagamentos/aviso',
      payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'credit_card' }, { id: 'debit_card' }] },
    })
    expect(JSON.stringify(chamadas[0]?.corpo)).not.toContain('cliente@exemplo.com')
  })

  it('se o provedor cair, guarda o pedido e completa na nova tentativa', async () => {
    foraDoAr = true
    expect((await comprar('mp-queda-1')).status).toBe(502)
    foraDoAr = false
    const r = await comprar('mp-queda-1')
    expect(r.status).toBe(200)
    expect(r.dados.pagamento.checkoutUrl).toMatch(/^https:/)
    expect((await comprar('mp-queda-1')).dados.codigo).toBe(r.dados.codigo)
  })

  it('não deixa simular nem marcar como pago à mão', async () => {
    const { dados } = await comprar()
    const simular = await api.chamar('POST', `/loja/pedidos/${dados.codigo}/simular-pagamento`, { resultado: 'aprovado' }, { token: loja })
    expect(simular.status).toBe(404)
    expect((await api.chamar('PATCH', `/pedidos/${dados.id}/status`, { status: 'Pago' }, { token: painel })).status).toBe(409)
  })
})

describe('aviso', () => {
  it('recusa assinatura errada, ausente ou malformada sem consultar nada', async () => {
    const { dados } = await comprar()
    pagar('100', dados)
    chamadas.length = 0
    for (const mudanca of [{ segredo: 'outro' }, { assinatura: '' }, { assinatura: 'ts=1,v1=zz' }, { assinatura: `ts=1783364016,v1=${'0'.repeat(64)}` }]) {
      expect((await avisar('100', mudanca)).status).toBe(401)
    }
    expect(chamadas).toHaveLength(0)
    expect((await ver(dados)).status).toBe('Pendente')
  })

  it('confirma o pagamento uma vez, mesmo com avisos repetidos', async () => {
    const { dados } = await comprar()
    pagar('200', dados)
    const r = await Promise.all([avisar('200'), avisar('200'), avisar('200')])
    expect(r.map((x) => x.status)).toEqual([200, 200, 200])
    const pedido = await ver(dados)
    expect(pedido).toMatchObject({ status: 'Pago', pagamento: { situacao: 'aprovado' }, observacoes: '' })
    expect(pedido.historico).toHaveLength(2)
  })

  it('não confia no conteúdo: valor, moeda ou situação diferentes não confirmam', async () => {
    const { dados } = await comprar()
    const casos: Pagamento[] = [{ transaction_amount: 1 }, { currency_id: 'ARS' }, { status: 'pending' }, { external_reference: 'NC-ZZZZZZ' }]
    for (const [i, mudanca] of casos.entries()) {
      pagar(`30${i}`, dados, mudanca)
      expect((await avisar(`30${i}`)).status).toBe(200)
    }
    expect((await ver(dados)).status).toBe('Pendente')
    expect((await avisar('999')).status).toBe(502)
    expect((await avisar('200', { tipo: 'merchant_order' })).status).toBe(200)
  })

  it('aceita nova tentativa depois de recusa', async () => {
    const { dados } = await comprar()
    pagar('400', dados, { status: 'rejected' })
    await avisar('400')
    expect((await ver(dados)).pagamento.situacao).toBe('recusado')
    pagar('401', dados)
    await avisar('401')
    await avisar('400')
    expect(await ver(dados)).toMatchObject({ status: 'Pago', pagamento: { situacao: 'aprovado' } })
  })

  it('no estorno cancela e devolve o estoque; o painel não estorna sozinho', async () => {
    const antes = await api.estoqueDe('NC07-PRE-M')
    const { dados } = await comprar()
    pagar('500', dados)
    await avisar('500')
    expect((await api.chamar('PATCH', `/pedidos/${dados.id}/status`, { status: 'Cancelado' }, { token: painel })).status).toBe(409)
    pagar('500', dados, { status: 'refunded' })
    await avisar('500')
    await avisar('500')
    expect(await ver(dados)).toMatchObject({ status: 'Cancelado', pagamento: { situacao: 'estornado' } })
    expect(await api.estoqueDe('NC07-PRE-M')).toBe(antes)
  })

  it('avisa a equipe quando o pagamento chega depois do cancelamento', async () => {
    const { dados } = await comprar()
    await api.chamar('PATCH', `/pedidos/${dados.id}/status`, { status: 'Cancelado' }, { token: painel })
    pagar('600', dados)
    await avisar('600')
    await avisar('600')
    const pedido = await ver(dados)
    expect(pedido).toMatchObject({ status: 'Cancelado', pagamento: { situacao: 'aprovado' } })
    expect(pedido.observacoes.match(/Pagamento 600 aprovado/g)).toHaveLength(1)
    pagar('600', dados, { status: 'refunded' })
    await avisar('600')
    expect((await ver(dados)).pagamento.situacao).toBe('estornado')
  })
})
