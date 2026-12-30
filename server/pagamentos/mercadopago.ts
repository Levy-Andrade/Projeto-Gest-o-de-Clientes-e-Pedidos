import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { codigoPedidoValido, paraCentavos, paraReais } from '../../compartilhado/regras.js'
import type { FormaPagamento } from '../../compartilhado/tipos.js'
import type { ConfigMercadoPago } from '../config.js'
import { ErroApi } from '../erros.js'
import type { AvisoPagamento, ProvedorExterno } from './provedor.js'

// Checkout Pro com preferência: a pessoa é levada ao site do Mercado Pago e nenhum dado de
// cartão passa por aqui. Referência:
// https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/preferences/create-preference/post
const API = 'https://api.mercadopago.com'
const TEMPO_LIMITE_MS = 10_000

const TIPOS: Record<FormaPagamento, string[]> = {
  pix: ['bank_transfer'],
  boleto: ['ticket'],
  cartao: ['credit_card', 'debit_card'],
}

const RESULTADOS: Readonly<Record<string, AvisoPagamento['resultado']>> = {
  approved: 'aprovado',
  rejected: 'recusado',
  cancelled: 'recusado',
  refunded: 'estornado',
  charged_back: 'estornado',
}

const preferenciaSchema = z.object({ id: z.string().min(1), init_point: z.url({ protocol: /^https$/ }) })
const pagamentoSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  status: z.string(),
  transaction_amount: z.number(),
  currency_id: z.string(),
  external_reference: z.string().nullish(),
})

/**
 * Confere `x-signature` ("ts=...,v1=..."): HMAC-SHA256 do texto
 * `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` com a assinatura secreta do painel deles.
 */
export function assinaturaConfere(segredo: string, id: string, cabecalhos: Headers): boolean {
  const pedidoId = cabecalhos.get('x-request-id')
  const partes = new Map(
    (cabecalhos.get('x-signature') ?? '').split(',').map((parte) => {
      const corte = parte.indexOf('=')
      return [parte.slice(0, corte).trim(), parte.slice(corte + 1).trim()] as const
    }),
  )
  const ts = partes.get('ts')
  const v1 = partes.get('v1')
  if (!pedidoId || !ts || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) return false
  const esperado = createHmac('sha256', segredo).update(`id:${id};request-id:${pedidoId};ts:${ts};`).digest()
  return timingSafeEqual(esperado, Buffer.from(v1, 'hex'))
}

export function criarMercadoPago(config: ConfigMercadoPago, buscar: typeof fetch = fetch): ProvedorExterno {
  async function chamar(caminho: string, corpo?: object): Promise<unknown> {
    let resposta: Response
    try {
      resposta = await buscar(`${API}${caminho}`, {
        method: corpo ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
        ...(corpo ? { body: JSON.stringify(corpo) } : {}),
        signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      })
    } catch (erro) {
      console.error('[mercadopago] sem resposta:', erro instanceof Error ? erro.name : 'erro')
      throw new ErroApi(502, 'O Mercado Pago não respondeu. Tente de novo em instantes.')
    }
    if (!resposta.ok) {
      // Só o código vai para o registro: o corpo pode trazer dados de quem pagou.
      console.error(`[mercadopago] ${caminho.split('/').slice(0, 3).join('/')} respondeu ${resposta.status}`)
      throw new ErroApi(502, 'O Mercado Pago recusou a solicitação. Tente de novo em instantes.')
    }
    return resposta.json()
  }

  function conferir<S extends z.ZodType>(esquema: S, valor: unknown): z.output<S> {
    const r = esquema.safeParse(valor)
    if (r.success) return r.data
    console.error('[mercadopago] resposta fora do formato esperado:', r.error.issues.map((i) => i.path.join('.')).join(', '))
    throw new ErroApi(502, 'O Mercado Pago respondeu de um jeito inesperado.')
  }

  return {
    nome: 'mercadopago',
    tipo: 'externo',

    async criarCheckout({ codigo, forma, totalCentavos }) {
      const paginaDoPedido = `${config.urlLoja}/pedido/${codigo}`
      const resposta = await chamar('/checkout/preferences', {
        // Um item só, com o total pronto: descontos e frete já foram calculados aqui.
        items: [{ id: codigo, title: `Pedido ${codigo}`, quantity: 1, currency_id: 'BRL', unit_price: paraReais(totalCentavos) }],
        external_reference: codigo,
        back_urls: { success: paginaDoPedido, pending: paginaDoPedido, failure: paginaDoPedido },
        auto_return: 'approved',
        notification_url: `${config.urlApi}/api/pagamentos/aviso`,
        payment_methods: {
          // Mantém o meio escolhido na loja; o desconto do Pix não pode virar desconto no cartão.
          excluded_payment_types: Object.entries(TIPOS)
            .filter(([f]) => f !== forma)
            .flatMap(([, tipos]) => tipos.map((id) => ({ id }))),
        },
      })
      const preferencia = conferir(preferenciaSchema, resposta)
      return { referencia: preferencia.id, url: preferencia.init_point }
    },

    async lerAviso({ url, cabecalhos }) {
      const id = url.searchParams.get('data.id') ?? ''
      if (!assinaturaConfere(config.segredoAviso, id, cabecalhos)) {
        throw new ErroApi(401, 'Assinatura do aviso inválida.')
      }
      if (url.searchParams.get('type') !== 'payment' || !/^\d{1,30}$/.test(id)) return null
      // O conteúdo do aviso não é usado: a situação vem sempre da consulta.
      const pagamento = conferir(pagamentoSchema, await chamar(`/v1/payments/${id}`))
      const codigo = pagamento.external_reference ?? ''
      if (pagamento.id !== id || !codigoPedidoValido(codigo)) return null
      return {
        codigo,
        pagamentoId: id,
        valorCentavos: paraCentavos(pagamento.transaction_amount),
        moeda: pagamento.currency_id,
        resultado: RESULTADOS[pagamento.status] ?? 'aguardando',
      }
    },
  }
}
