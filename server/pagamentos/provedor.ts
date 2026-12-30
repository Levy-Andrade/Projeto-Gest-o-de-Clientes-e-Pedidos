import type { FormaPagamento, Pagamento } from '../../compartilhado/tipos.js'

export interface DadosCobranca {
  codigo: string
  forma: FormaPagamento
  totalCentavos: number
}

/** O que o provedor confirmou sobre um pagamento, já consultado na fonte. */
export interface AvisoPagamento {
  codigo: string
  pagamentoId: string
  valorCentavos: number
  moeda: string
  resultado: 'aprovado' | 'recusado' | 'estornado' | 'aguardando'
}

interface Base {
  readonly nome: Pagamento['provedor']
}

/** Tudo acontece aqui mesmo, sem rede: entra na transação do pedido. */
export interface ProvedorLocal extends Base {
  readonly tipo: 'local'
  gerar(dados: DadosCobranca): { pixCopiaECola: string | null; boletoLinha: string | null }
}

/** A pessoa paga no site do provedor e o resultado chega por aviso (webhook). */
export interface ProvedorExterno extends Base {
  readonly tipo: 'externo'
  criarCheckout(dados: DadosCobranca): Promise<{ referencia: string; url: string }>
  /** Devolve null quando o aviso não é sobre um pagamento de pedido nosso. */
  lerAviso(aviso: { url: URL; cabecalhos: Headers }): Promise<AvisoPagamento | null>
}

export type ProvedorPagamento = ProvedorLocal | ProvedorExterno
