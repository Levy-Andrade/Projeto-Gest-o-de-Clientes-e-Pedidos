import { decodificarPedido } from '../../compartilhado/regras.js'
import type { Pedido, Produto, RespostaApi, SessaoLoja, SessaoPainel } from '../../compartilhado/tipos.js'
import { ErroServico, SESSAO_VENCIDA, type Servicos } from './contrato'

const CHAVE = 'gestao:sessao-api'

function lerToken(): string | null {
  try { return localStorage.getItem(CHAVE) } catch { return null }
}

type Filtro = Record<string, string | number | string[] | undefined>

function consulta(filtro: object = {}): string {
  const p = new URLSearchParams()
  for (const [chave, valor] of Object.entries(filtro as Filtro)) {
    if (valor === undefined || valor === '' || (Array.isArray(valor) && valor.length === 0)) continue
    p.set(chave, Array.isArray(valor) ? valor.join(',') : String(valor))
  }
  const texto = p.toString()
  return texto ? `?${texto}` : ''
}

export function criarServicosApi(url: string): Servicos {
  const base = url.replace(/\/+$/, '')

  async function pedir<T>(metodo: string, caminho: string, corpo?: unknown, extra: { token?: string; cabecalhos?: Record<string, string> } = {}): Promise<T> {
    const token = extra.token ?? lerToken()
    let resposta: Response
    try {
      resposta = await fetch(base + caminho, {
        method: metodo,
        headers: {
          Accept: 'application/json',
          ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...extra.cabecalhos,
        },
        ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        signal: AbortSignal.timeout(20_000),
      })
    } catch (erro) {
      const demorou = erro instanceof DOMException && erro.name === 'TimeoutError'
      throw new ErroServico(0, demorou ? 'O servidor demorou para responder. Tente de novo.' : 'Não foi possível falar com o servidor. Confira a conexão e tente de novo.')
    }
    let dados: RespostaApi<T> | null = null
    try { dados = (await resposta.json()) as RespostaApi<T> } catch { /* resposta sem JSON: tratada abaixo */ }
    if (resposta.ok && dados?.sucesso) return dados.dados
    // Só derruba a sessão do painel; o token da loja usado na simulação não conta.
    if (resposta.status === 401 && token && !extra.token) {
      localStorage.removeItem(CHAVE)
      window.dispatchEvent(new Event(SESSAO_VENCIDA))
    }
    if (dados && !dados.sucesso) throw new ErroServico(resposta.status, dados.mensagem, dados.erros ?? [])
    throw new ErroServico(resposta.status, 'O servidor respondeu de um jeito inesperado. Tente de novo em instantes.')
  }

  const guardar = (s: SessaoPainel) => {
    localStorage.setItem(CHAVE, s.token)
    return s
  }

  const acharPorCodigo = async (codigo: string) => {
    const lista = await servicos.pedidos.listar({ busca: codigo, porPagina: 5 })
    return lista.itens.find((p) => p.codigo === codigo) ?? null
  }

  const servicos: Servicos = {
    modo: 'api',
    entrar: async (email, senha) => {
      localStorage.removeItem(CHAVE)
      return guardar(await pedir<SessaoPainel>('POST', '/auth/entrar', { email, senha }))
    },
    cadastrar: async (dados) => {
      localStorage.removeItem(CHAVE)
      return guardar(await pedir<SessaoPainel>('POST', '/auth/cadastro', dados))
    },
    eu: () => pedir('GET', '/auth/eu'),
    sair: () => localStorage.removeItem(CHAVE),
    temSessao: () => lerToken() !== null,
    salvarEmpresa: (empresa) => pedir('PUT', '/empresa', empresa),
    equipe: () => pedir('GET', '/equipe'),
    clientes: {
      listar: (f) => pedir('GET', `/clientes${consulta(f)}`),
      abrir: (id) => pedir('GET', `/clientes/${id}`),
      criar: (d) => pedir('POST', '/clientes', d),
      salvar: (id, d) => pedir('PUT', `/clientes/${id}`, d),
      excluir: (id) => pedir('DELETE', `/clientes/${id}`),
    },
    produtos: {
      listar: (f) => pedir('GET', `/produtos${consulta(f)}`),
      abrir: (id) => pedir('GET', `/produtos/${id}`),
      criar: (d) => pedir('POST', '/produtos', d),
      salvar: (id, d) => pedir('PUT', `/produtos/${id}`, d),
      excluir: (id) => pedir('DELETE', `/produtos/${id}`),
      mudarEstoque: async (sku, estoque) => { await pedir('PATCH', '/produtos/estoque', { sku, estoque }) },
    },
    pedidos: {
      listar: (f) => pedir('GET', `/pedidos${consulta(f)}`),
      abrir: (id) => pedir('GET', `/pedidos/${id}`),
      criar: (d) => pedir('POST', '/pedidos', d),
      mudarStatus: (id, status) => pedir('PATCH', `/pedidos/${id}/status`, { status }),
    },
    resumo: (dias) => pedir('GET', `/painel/resumo?dias=${dias}`),

    // Com servidor a simulação é uma compra de verdade: a cliente de exemplo entra na loja, compra e paga.
    async simularPedidoDaLoja() {
      const loja = await pedir<SessaoLoja>('POST', '/loja/conta/entrar', { email: 'cliente@exemplo.com', senha: 'nucleo123' })
      const produtos = await pedir<Produto[]>('GET', '/loja/produtos')
      const livres = produtos.flatMap((p) => p.variacoes.filter((v) => v.estoque > 0))
      const escolhida = livres[Math.floor(Math.random() * livres.length)]
      if (!escolhida) throw new ErroServico(409, 'Não há nada em estoque para simular uma compra.')
      const compra = await pedir<Pedido>('POST', '/loja/pedidos', {
        itens: [{ sku: escolhida.sku, quantidade: 1 }],
        pagamento: 'pix',
        endereco: loja.cliente.endereco ?? { cep: '00000-100', rua: 'Rua das Amostras', numero: '10', bairro: 'Vila Exemplo', cidade: 'São Paulo', uf: 'SP' },
      }, { token: loja.token, cabecalhos: { 'Idempotency-Key': crypto.randomUUID() } })
      await pedir('POST', `/loja/pedidos/${compra.codigo}/simular-pagamento`, { resultado: 'aprovado' }, { token: loja.token })
      const pedido = await acharPorCodigo(compra.codigo)
      if (!pedido) throw new ErroServico(404, 'A compra foi feita, mas o pedido não apareceu no painel.')
      return pedido
    },

    // Com servidor o pedido já está no banco: o fragmento serve só para saber qual abrir.
    async receberPedidoDaLoja(fragmento) {
      const lido = decodificarPedido(fragmento)
      if (!lido) throw new ErroServico(422, 'O link do pedido está incompleto ou foi alterado.')
      const pedido = await acharPorCodigo(lido.codigo)
      if (!pedido) throw new ErroServico(404, `O pedido ${lido.codigo} não está neste painel.`)
      return { pedido, novo: false }
    },
    carregarExemplos: () => Promise.reject(new ErroServico(400, 'Com servidor, os dados de exemplo são criados pelo comando npm run api:exemplos.')),
  }
  return servicos
}
