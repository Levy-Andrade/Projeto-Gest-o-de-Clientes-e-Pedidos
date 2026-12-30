import type {
  Cliente, ClienteDetalhe, ClienteEntrada, Empresa, ErroDeCampo, Lista, OrdemClientes, OrdemPedidos, OrdemProdutos,
  OrigemPedido, Pedido, PedidoPainelEntrada, PeriodoResumo, Produto, ProdutoEntrada, Resumo, ResultadoExclusao,
  SessaoPainel, StatusPedido, Usuario,
} from '../../compartilhado/tipos.js'

export type * from '../../compartilhado/tipos.js'

/** Falha com frase pronta para a pessoa, igual nos dois modos. */
export class ErroServico extends Error {
  status: number
  erros: ErroDeCampo[]
  constructor(status: number, mensagem: string, erros: ErroDeCampo[] = []) {
    super(mensagem)
    this.name = 'ErroServico'
    this.status = status
    this.erros = erros
  }
}

export interface Pagina { pagina?: number; porPagina?: number; busca?: string }
export interface FiltroPedidos extends Pagina {
  ordem?: OrdemPedidos
  status?: StatusPedido[]
  origem?: OrigemPedido
  clienteId?: number
  /** AAAA-MM-DD, os dois dias incluídos. */
  de?: string
  ate?: string
}
export interface FiltroClientes extends Pagina { ordem?: OrdemClientes }
export interface FiltroProdutos extends Pagina { ordem?: OrdemProdutos; categoria?: string; estoque?: 'baixo' }

export interface CadastroEntrada { nome: string; email: string; senha: string; empresa: Empresa }

export interface Servicos {
  modo: 'demonstracao' | 'api'
  entrar(email: string, senha: string): Promise<SessaoPainel>
  cadastrar(dados: CadastroEntrada): Promise<SessaoPainel>
  eu(): Promise<{ usuario: Usuario; empresa: Empresa }>
  sair(): void
  temSessao(): boolean
  salvarEmpresa(empresa: Empresa): Promise<Empresa>
  equipe(): Promise<Usuario[]>

  clientes: {
    listar(filtro?: FiltroClientes): Promise<Lista<Cliente>>
    abrir(id: number): Promise<ClienteDetalhe>
    criar(dados: ClienteEntrada): Promise<Cliente>
    salvar(id: number, dados: ClienteEntrada): Promise<Cliente>
    excluir(id: number): Promise<ResultadoExclusao>
  }
  produtos: {
    listar(filtro?: FiltroProdutos): Promise<Lista<Produto>>
    abrir(id: number): Promise<Produto>
    criar(dados: ProdutoEntrada): Promise<Produto>
    salvar(id: number, dados: ProdutoEntrada): Promise<Produto>
    excluir(id: number): Promise<ResultadoExclusao>
    mudarEstoque(sku: string, estoque: number): Promise<void>
  }
  pedidos: {
    listar(filtro?: FiltroPedidos): Promise<Lista<Pedido>>
    abrir(id: number): Promise<Pedido>
    criar(dados: PedidoPainelEntrada): Promise<Pedido>
    mudarStatus(id: number, status: StatusPedido): Promise<Pedido>
  }
  resumo(dias: PeriodoResumo): Promise<Resumo>

  /** Faz chegar um pedido novo, como se alguém tivesse comprado na loja. Só na empresa Núcleo. */
  simularPedidoDaLoja(): Promise<Pedido>
  /** Lê o fragmento enviado pela loja. `novo` é falso quando o pedido já estava no painel. */
  receberPedidoDaLoja(fragmento: string): Promise<{ pedido: Pedido; novo: boolean }>
  /** Troca os dados da empresa atual pelos de exemplo. Só na demonstração. */
  carregarExemplos(): Promise<void>
}

export const CONTA_DEMO = { email: 'demo@nucleo.com', senha: 'nucleo123' }
export const CONTA_OPERADOR = { email: 'operador@nucleo.com', senha: 'nucleo123' }
export const ehContaDaNucleo = (u: Pick<Usuario, 'email'>) => u.email === CONTA_DEMO.email || u.email === CONTA_OPERADOR.email

export const SESSAO_VENCIDA = 'gestao:sessao-vencida'
