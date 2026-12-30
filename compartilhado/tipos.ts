// Tipos combinados entre a loja, o painel e a API. Só tipos: nada aqui vira código em execução.

export type Categoria = 'Camisetas' | 'Oversized' | 'Regatas' | 'Manga longa' | 'Shorts' | 'Acessórios'

export interface Cor {
  id: string
  nome: string
  hex: string
  imagens: string[]
}

export interface Variacao {
  sku: string
  cor: string
  tamanho: string
  estoque: number
}

export interface Produto {
  id: number
  slug: string
  nome: string
  /** Texto livre: na Núcleo é uma `Categoria`, mas outras empresas criam as suas. */
  categoria: string
  preco: number
  precoAntigo: number | null
  selo: 'NOVO' | 'OFERTA' | null
  descricao: string
  composicao: string
  modelagem: string
  cores: Cor[]
  tamanhos: string[]
  variacoes: Variacao[]
  ativo: boolean
}

export interface Endereco {
  cep: string
  rua: string
  numero: string
  complemento?: string
  bairro: string
  cidade: string
  uf: string
}

export interface Cliente {
  id: number
  nome: string
  email: string
  telefone: string
  endereco: Endereco | null
  ativo: boolean
  observacoes: string
  criadoEm: string
  /** Todos os pedidos, inclusive pendentes e cancelados. */
  totalPedidos: number
  /** Soma dos pedidos que contam como faturamento (sem Pendente e Cancelado). */
  totalGasto: number
  ultimoPedidoEm: string | null
}

export type StatusPedido = 'Pendente' | 'Pago' | 'Separacao' | 'Enviado' | 'Entregue' | 'Cancelado'
export type FormaPagamento = 'pix' | 'cartao' | 'boleto'
export type SituacaoPagamento = 'aguardando' | 'aprovado' | 'recusado' | 'estornado'
export type OrigemPedido = 'loja' | 'painel'

export interface ItemPedido {
  produtoId: number
  slug: string
  nome: string
  sku: string
  cor: string
  tamanho: string
  imagem: string
  quantidade: number
  precoUnitario: number
  total: number
}

export interface EventoPedido {
  status: StatusPedido
  em: string
  por: string
}

export interface Pagamento {
  forma: FormaPagamento
  situacao: SituacaoPagamento
  provedor: 'demonstracao' | 'mercadopago'
  pixCopiaECola?: string
  boletoLinha?: string
  checkoutUrl?: string
}

export interface Pedido {
  id: number
  codigo: string
  origem: OrigemPedido
  clienteId: number
  cliente: { nome: string; email: string; telefone: string }
  endereco: Endereco | null
  itens: ItemPedido[]
  subtotal: number
  desconto: number
  descontoPix: number
  frete: number
  total: number
  cupom: string | null
  status: StatusPedido
  pagamento: Pagamento
  historico: EventoPedido[]
  observacoes: string
  criadoEm: string
}

export interface Usuario {
  id: number
  nome: string
  email: string
  perfil: 'Administrador' | 'Operador'
}

export interface Empresa {
  nome: string
  segmento: 'moda' | 'alimentacao' | 'beleza' | 'outro'
  vendePor: ('loja' | 'whatsapp' | 'fisica')[]
  equipe: 'so-eu' | '2-5' | '6-20' | '20+'
}

// ---------------------------------------------------------------- respostas

export interface ErroDeCampo {
  campo: string
  mensagem: string
}

export type RespostaApi<T> =
  | { sucesso: true; dados: T }
  | { sucesso: false; mensagem: string; erros: ErroDeCampo[] }

export interface Lista<T> {
  itens: T[]
  pagina: number
  porPagina: number
  total: number
  paginas: number
}

/** Resposta de DELETE: quem já tem pedidos é desativado em vez de apagado. */
export interface ResultadoExclusao {
  id: number
  situacao: 'excluido' | 'desativado'
}

export interface SessaoPainel {
  token: string
  usuario: Usuario
  empresa: Empresa
}

export interface SessaoLoja {
  token: string
  cliente: Cliente
}

export interface ClienteDetalhe extends Cliente {
  pedidos: Pedido[]
}

// ------------------------------------------------------------------ entradas

export interface ItemEntrada {
  sku: string
  quantidade: number
}

export interface CalculoEntrada {
  itens: ItemEntrada[]
  cupom?: string | null
  pagamento: FormaPagamento
}

export interface PedidoLojaEntrada extends CalculoEntrada {
  endereco: Endereco
}

export interface PedidoPainelEntrada extends CalculoEntrada {
  clienteId: number
  observacoes?: string
}

export interface ClienteEntrada {
  nome: string
  email: string
  telefone: string
  endereco?: Endereco | null
  ativo?: boolean
  observacoes?: string
}

/** `slug` nunca é enviado; `sku` vazio ou ausente é criado pelo servidor. */
export interface ProdutoEntrada {
  nome: string
  categoria: string
  preco: number
  precoAntigo?: number | null
  selo?: 'NOVO' | 'OFERTA' | null
  descricao?: string
  composicao?: string
  modelagem?: string
  cores: { id?: string; nome: string; hex?: string; imagens?: string[] }[]
  tamanhos: string[]
  /** `cor` é o id da cor. */
  variacoes: { sku?: string; cor: string; tamanho: string; estoque: number }[]
  ativo?: boolean
}

export interface Totais {
  subtotal: number
  desconto: number
  descontoPix: number
  frete: number
  total: number
}

export interface Calculo extends Totais {
  avisos: string[]
}

/** Nome do campo; com `-` na frente, do maior para o menor (ou do mais novo para o mais antigo). */
export type Ordem<Campo extends string> = Campo | `-${Campo}`
export type OrdemPedidos = Ordem<'criadoEm' | 'total' | 'codigo' | 'cliente'>
export type OrdemClientes = Ordem<'nome' | 'criadoEm' | 'totalGasto' | 'totalPedidos' | 'ultimoPedidoEm'>
export type OrdemProdutos = Ordem<'nome' | 'preco' | 'estoque' | 'criadoEm' | 'categoria'>

// -------------------------------------------------------------------- resumo

export type PeriodoResumo = 7 | 30 | 90

export interface Resumo {
  faturamento: number
  faturamentoAnterior: number
  pedidos: number
  pedidosAnterior: number
  ticketMedio: number
  ticketMedioAnterior: number
  clientesNovos: number
  clientesNovosAnterior: number
  vendasPorDia: { dia: string; total: number; pedidos: number }[]
  porStatus: { status: StatusPedido; quantidade: number; total: number }[]
  porCategoria: { categoria: string; total: number }[]
  maisVendidos: { produtoId: number; nome: string; imagem: string; quantidade: number; total: number }[]
  estoqueBaixo: {
    sku: string
    produtoId: number
    nome: string
    cor: string
    tamanho: string
    estoque: number
  }[]
  ultimosPedidos: Pedido[]
}

// ------------------------------------------------------- ligação loja → painel

/** O que vai no fragmento `#pedido=`. Sem e-mail, telefone, documento ou endereço. */
export interface PedidoCompartilhado {
  codigo: string
  criadoEm: string
  cliente: { nome: string; cidade: string; uf: string }
  itens: ItemEntrada[]
  cupom: string | null
  pagamento: FormaPagamento
  pago: boolean
}
