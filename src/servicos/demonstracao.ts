import {
  ESTOQUE_BAIXO, HEX_PADRAO, QUANTIDADE_MAXIMA_POR_ITEM, acharVariacao, boletoDemonstracao, calcularTotais,
  codigoPedidoValido, cupomValido, decodificarPedido, emailValido, gerarCodigoPedido, gerarSlug, montarItem,
  normalizarCupom, normalizarEmail, pixDemonstracao, podeMudarStatus, resumirCliente, senhaValida, situacaoAposStatus,
  telefoneValido, cepValido, ufValida, formatarTelefone, formatarCep,
} from '../../compartilhado/regras.js'
import { calcularResumo, diaBrasilia } from '../../compartilhado/resumo.js'
import type {
  Cliente, ClienteEntrada, Empresa, Endereco, ErroDeCampo, FormaPagamento, ItemEntrada, Lista, Pedido, Produto, ProdutoEntrada,
  SessaoPainel, StatusPedido, Usuario,
} from '../../compartilhado/tipos.js'
import { simplificar } from '../uteis/formato'
import { sugerirSku } from '../uteis/sku'
import { ID_NUCLEO, dadosDeExemplo, gravar, ler, type Banco, type ClienteGuardado, type Conta, type EmpresaGuardada } from './banco'
import { ErroServico, SESSAO_VENCIDA, type Servicos } from './contrato'
import { criarSal, derivarSenha } from './senha'

const CHAVE_SESSAO = 'gestao:sessao-demonstracao'

const usuarioDe = ({ id, nome, email, perfil }: Conta): Usuario => ({ id, nome, email, perfil })
const proximoId = (lista: { id: number }[]) => lista.reduce((m, x) => Math.max(m, x.id), 0) + 1
const agora = () => new Date().toISOString()

function paginar<T>(itens: T[], pagina = 1, porPagina = 20): Lista<T> {
  const paginas = Math.max(1, Math.ceil(itens.length / porPagina))
  const atual = Math.min(Math.max(1, pagina), paginas)
  return { itens: itens.slice((atual - 1) * porPagina, atual * porPagina), pagina: atual, porPagina, total: itens.length, paginas }
}

function ordenar<T>(itens: T[], ordem: string, valor: (item: T, campo: string) => string | number): T[] {
  const desce = ordem.startsWith('-')
  const campo = desce ? ordem.slice(1) : ordem
  return itens.sort((a, b) => {
    const x = valor(a, campo)
    const y = valor(b, campo)
    const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR')
    return desce ? -r : r
  })
}

const estoqueTotal = (p: Produto) => p.variacoes.reduce((s, v) => s + v.estoque, 0)

export function criarServicosDemonstracao(): Servicos {
  const idSessao = (): number | null => {
    try { return Number(localStorage.getItem(CHAVE_SESSAO)) || null } catch { return null }
  }

  function contexto(banco: Banco): { conta: Conta; empresa: EmpresaGuardada } {
    const conta = banco.contas.find((c) => c.id === idSessao())
    const empresa = banco.empresas.find((e) => e.id === conta?.empresaId)
    if (!conta || !empresa) {
      localStorage.removeItem(CHAVE_SESSAO)
      window.dispatchEvent(new Event(SESSAO_VENCIDA))
      throw new ErroServico(401, 'Sua sessão terminou. Entre de novo.')
    }
    return { conta, empresa }
  }

  async function consultar<T>(fazer: (e: EmpresaGuardada, c: Conta) => T): Promise<T> {
    const { conta, empresa } = contexto(ler())
    return fazer(empresa, conta)
  }

  /** Lê, altera e grava de uma vez. Se algo falhar no meio, nada é gravado. */
  async function alterar<T>(fazer: (e: EmpresaGuardada, c: Conta, b: Banco) => T): Promise<T> {
    const banco = ler()
    const { conta, empresa } = contexto(banco)
    empresa.alterada = true
    const resultado = fazer(empresa, conta, banco)
    gravar(banco)
    return structuredClone(resultado)
  }

  const soAdministrador = (c: Conta) => {
    if (c.perfil !== 'Administrador') throw new ErroServico(403, 'Só quem é administrador pode fazer isso.')
  }

  const abrirSessao = (conta: Conta, empresa: EmpresaGuardada): SessaoPainel => {
    try { localStorage.setItem(CHAVE_SESSAO, String(conta.id)) } catch {
      throw new ErroServico(500, 'O navegador não deixou salvar. Libere o armazenamento deste site.')
    }
    return { token: `demonstracao-${conta.id}`, usuario: usuarioDe(conta), empresa: empresa.dados }
  }

  // -------------------------------------------------------------- clientes
  const completar = (e: EmpresaGuardada, c: ClienteGuardado): Cliente =>
    ({ ...c, ...resumirCliente(e.pedidos.filter((p) => p.clienteId === c.id)) })

  const acharCliente = (e: EmpresaGuardada, id: number) => {
    const c = e.clientes.find((x) => x.id === id)
    if (!c) throw new ErroServico(404, 'Este cliente não existe ou foi excluído.')
    return c
  }

  function validarCliente(e: EmpresaGuardada, d: ClienteEntrada, atual?: ClienteGuardado): ClienteEntrada {
    const erros: ErroDeCampo[] = []
    const email = normalizarEmail(d.email)
    if (d.nome.trim().length < 2) erros.push({ campo: 'nome', mensagem: 'Escreva o nome do cliente.' })
    // Pedido recebido por link da loja chega sem e-mail e telefone; nesse caso os dois podem continuar vazios.
    const semContato = atual !== undefined && atual.email === ''
    if (!(semContato && email === '') && !emailValido(email)) erros.push({ campo: 'email', mensagem: 'Confira o e-mail. Exemplo: nome@exemplo.com' })
    if (!(semContato && d.telefone.trim() === '') && !telefoneValido(d.telefone)) erros.push({ campo: 'telefone', mensagem: 'Escreva o DDD e o número. Exemplo: (11) 90000-0000' })
    const end = d.endereco
    if (end && !(semContato && end.cep === '')) {
      if (!cepValido(end.cep)) erros.push({ campo: 'endereco.cep', mensagem: 'O CEP tem 8 números.' })
      for (const campo of ['rua', 'numero', 'bairro', 'cidade'] as const) {
        if (!end[campo].trim()) erros.push({ campo: `endereco.${campo}`, mensagem: 'Preencha este campo.' })
      }
      if (!ufValida(end.uf)) erros.push({ campo: 'endereco.uf', mensagem: 'Escolha o estado.' })
    }
    if (erros.length) throw new ErroServico(422, 'Confira os campos destacados.', erros)
    if (email && e.clientes.some((c) => c.email === email && c.id !== atual?.id)) {
      throw new ErroServico(409, 'Já existe um cliente com este e-mail.', [{ campo: 'email', mensagem: 'Já existe um cliente com este e-mail.' }])
    }
    const endereco: Endereco | null = end
      ? { ...end, cep: formatarCep(end.cep), rua: end.rua.trim(), numero: end.numero.trim(), bairro: end.bairro.trim(), cidade: end.cidade.trim() }
      : null
    return { ...d, nome: d.nome.trim(), email, telefone: formatarTelefone(d.telefone), endereco }
  }

  // -------------------------------------------------------------- produtos
  const acharProduto = (e: EmpresaGuardada, id: number) => {
    const p = e.produtos.find((x) => x.id === id)
    if (!p) throw new ErroServico(404, 'Este produto não existe ou foi excluído.')
    return p
  }

  function montarProduto(e: EmpresaGuardada, d: ProdutoEntrada, atual?: Produto): Produto {
    const erros: ErroDeCampo[] = []
    const nome = d.nome.trim()
    if (nome.length < 2) erros.push({ campo: 'nome', mensagem: 'Escreva o nome do produto.' })
    if (!d.categoria.trim()) erros.push({ campo: 'categoria', mensagem: 'Escolha uma categoria.' })
    if (!(d.preco > 0)) erros.push({ campo: 'preco', mensagem: 'O preço precisa ser maior que zero.' })
    if (d.precoAntigo != null && d.precoAntigo <= d.preco) erros.push({ campo: 'precoAntigo', mensagem: 'O preço antigo precisa ser maior que o atual.' })
    if (d.cores.length === 0) erros.push({ campo: 'cores', mensagem: 'Adicione pelo menos uma opção.' })
    if (d.tamanhos.length === 0) erros.push({ campo: 'tamanhos', mensagem: 'Adicione pelo menos uma opção.' })
    if (d.variacoes.some((v) => !Number.isInteger(v.estoque) || v.estoque < 0)) erros.push({ campo: 'variacoes', mensagem: 'O estoque precisa ser um número inteiro, de zero para cima.' })
    const cores = d.cores.map((c) => ({ id: c.id || gerarSlug(c.nome), nome: c.nome.trim(), hex: c.hex || HEX_PADRAO, imagens: c.imagens ?? [] }))
    if (new Set(cores.map((c) => c.id)).size !== cores.length) erros.push({ campo: 'cores', mensagem: 'Há duas opções com o mesmo nome.' })
    if (new Set(d.tamanhos).size !== d.tamanhos.length) erros.push({ campo: 'tamanhos', mensagem: 'Há duas opções com o mesmo nome.' })
    if (erros.length) throw new ErroServico(422, 'Confira os campos destacados.', erros)

    const usados = new Set(e.produtos.filter((p) => p.id !== atual?.id).flatMap((p) => p.variacoes.map((v) => v.sku)))
    const variacoes = d.variacoes.map((v) => {
      const cor = cores.find((c) => c.id === v.cor)
      const sku = v.sku?.trim().toUpperCase() || sugerirSku(nome, cor?.nome ?? v.cor, v.tamanho, usados)
      if (usados.has(sku)) throw new ErroServico(409, `O SKU ${sku} já está em uso.`, [{ campo: 'variacoes', mensagem: `O SKU ${sku} já está em uso.` }])
      usados.add(sku)
      return { sku, cor: v.cor, tamanho: v.tamanho, estoque: v.estoque }
    })
    let slug = atual?.slug ?? (gerarSlug(nome) || 'produto')
    for (let n = 2; e.produtos.some((p) => p.slug === slug && p.id !== atual?.id); n++) slug = `${gerarSlug(nome)}-${n}`
    return {
      id: atual?.id ?? proximoId(e.produtos),
      slug, nome, categoria: d.categoria.trim(), preco: d.preco, precoAntigo: d.precoAntigo ?? null, selo: d.selo ?? null,
      descricao: d.descricao?.trim() ?? '', composicao: d.composicao?.trim() ?? '', modelagem: d.modelagem?.trim() ?? '',
      cores, tamanhos: d.tamanhos, variacoes, ativo: d.ativo ?? atual?.ativo ?? true,
    }
  }

  // --------------------------------------------------------------- pedidos
  const acharPedido = (e: EmpresaGuardada, id: number) => {
    const p = e.pedidos.find((x) => x.id === id)
    if (!p) throw new ErroServico(404, 'Este pedido não existe.')
    return p
  }

  function criarPedido(e: EmpresaGuardada, d: {
    cliente: ClienteGuardado; itens: ItemEntrada[]; cupom: string | null; pagamento: FormaPagamento
    origem: Pedido['origem']; por: string; observacoes?: string; codigo?: string; criadoEm?: string; pago?: boolean
    /** Pedido que já foi fechado na loja: desconta o que houver em vez de recusar. */
    jaVendido?: boolean
  }): Pedido {
    if (d.itens.length === 0) throw new ErroServico(422, 'Adicione pelo menos um item.', [{ campo: 'itens', mensagem: 'Adicione pelo menos um item.' }])
    if (d.cupom && !cupomValido(d.cupom)) throw new ErroServico(422, 'Este cupom não existe.', [{ campo: 'cupom', mensagem: 'Este cupom não existe.' }])
    const faltas: Record<string, number> = {}
    const itens = d.itens.map(({ sku, quantidade }, n) => {
      const achado = acharVariacao(e.produtos, sku)
      const campo = `itens.${n}.quantidade`
      if (!achado || (!achado.produto.ativo && !d.jaVendido)) throw new ErroServico(422, `O item ${sku} não está à venda.`, [{ campo: `itens.${n}.sku`, mensagem: 'Este item não está à venda.' }])
      if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > QUANTIDADE_MAXIMA_POR_ITEM) {
        throw new ErroServico(422, `A quantidade vai de 1 a ${QUANTIDADE_MAXIMA_POR_ITEM} por item.`, [{ campo, mensagem: `De 1 a ${QUANTIDADE_MAXIMA_POR_ITEM}.` }])
      }
      if (achado.variacao.estoque < quantidade && !d.jaVendido) {
        const restam = achado.variacao.estoque
        const mensagem = restam === 0 ? `${achado.produto.nome} está em falta nessa combinação.` : `Só há ${restam} de ${achado.produto.nome} nessa combinação.`
        throw new ErroServico(409, mensagem, [{ campo, mensagem }])
      }
      const falta = Math.max(0, quantidade - achado.variacao.estoque)
      if (falta > 0) faltas[sku] = falta
      achado.variacao.estoque = Math.max(0, achado.variacao.estoque - quantidade)
      return montarItem(achado.produto, achado.variacao, quantidade)
    })
    const totais = calcularTotais({ itens: itens.map((i) => ({ preco: i.precoUnitario, quantidade: i.quantidade })), cupom: d.cupom, pagamento: d.pagamento })
    let codigo = d.codigo ?? gerarCodigoPedido()
    while (e.pedidos.some((p) => p.codigo === codigo)) codigo = gerarCodigoPedido()
    const criadoEm = d.criadoEm ?? agora()
    const pedido: Pedido = {
      id: proximoId(e.pedidos), codigo, origem: d.origem, clienteId: d.cliente.id,
      cliente: { nome: d.cliente.nome, email: d.cliente.email, telefone: d.cliente.telefone },
      endereco: d.cliente.endereco, itens, ...totais, cupom: normalizarCupom(d.cupom),
      status: d.pago ? 'Pago' : 'Pendente',
      pagamento: {
        forma: d.pagamento, situacao: d.pago ? 'aprovado' : 'aguardando', provedor: 'demonstracao',
        ...(d.pagamento === 'pix' ? { pixCopiaECola: pixDemonstracao(codigo, totais.total) } : {}),
        ...(d.pagamento === 'boleto' ? { boletoLinha: boletoDemonstracao(totais.total) } : {}),
      },
      historico: [{ status: 'Pendente', em: criadoEm, por: d.por }, ...(d.pago ? [{ status: 'Pago' as const, em: criadoEm, por: 'Pagamento' }] : [])],
      observacoes: d.observacoes?.trim() ?? '', criadoEm,
    }
    e.pedidos.push(pedido)
    for (const [sku, falta] of Object.entries(faltas)) e.faltas = { ...e.faltas, [`${codigo}:${sku}`]: falta }
    return pedido
  }

  function receber(e: EmpresaGuardada, fragmento: string): { pedido: Pedido; novo: boolean } {
    const lido = decodificarPedido(fragmento)
    if (!lido || !codigoPedidoValido(lido.codigo)) throw new ErroServico(422, 'O link do pedido está incompleto ou foi alterado. Nada foi importado.')
    const existente = e.pedidos.find((p) => p.codigo === lido.codigo)
    if (existente) return { pedido: existente, novo: false }
    if (Date.parse(lido.criadoEm) > Date.now() + 10 * 60_000) throw new ErroServico(422, 'O link do pedido traz uma data que ainda não chegou. Nada foi importado.')
    if (Date.parse(lido.criadoEm) < Date.now() - 366 * 86_400_000) throw new ErroServico(422, 'O link do pedido é antigo demais. Nada foi importado.')
    if (lido.itens.some((i) => !acharVariacao(e.produtos, i.sku))) throw new ErroServico(422, 'O link do pedido traz um item que não existe no catálogo. Nada foi importado.')
    const mesmo = (c: ClienteGuardado) => c.email === '' && simplificar(c.nome) === simplificar(lido.cliente.nome) && c.endereco?.uf === lido.cliente.uf
    let cliente = e.clientes.find(mesmo)
    if (!cliente) {
      cliente = {
        id: proximoId(e.clientes), nome: lido.cliente.nome, email: '', telefone: '', ativo: true, criadoEm: lido.criadoEm,
        observacoes: 'Veio da loja por link. E-mail, telefone e endereço completo não são enviados por esse caminho.',
        endereco: { cep: '', rua: '', numero: '', bairro: '', cidade: lido.cliente.cidade, uf: lido.cliente.uf },
      }
      e.clientes.push(cliente)
    }
    const pedido = criarPedido(e, {
      cliente, itens: lido.itens, cupom: lido.cupom, pagamento: lido.pagamento, pago: lido.pago,
      codigo: lido.codigo, criadoEm: lido.criadoEm, origem: 'loja', por: 'Loja', jaVendido: true,
    })
    return { pedido, novo: true }
  }

  return {
    modo: 'demonstracao',

    async entrar(email, senha) {
      const alvo = ler().contas.find((c) => c.email === normalizarEmail(email))
      // Deriva mesmo sem achar a conta, para o tempo de resposta não dizer se o e-mail existe.
      const derivada = await derivarSenha(senha, alvo?.sal ?? 'conta-inexistente')
      const empresa = ler().empresas.find((e) => e.id === alvo?.empresaId)
      if (!alvo || !empresa || alvo.senha !== derivada) throw new ErroServico(401, 'E-mail ou senha não conferem.')
      return abrirSessao(alvo, empresa)
    },

    async cadastrar(d) {
      const email = normalizarEmail(d.email)
      const erros: ErroDeCampo[] = []
      if (d.empresa.nome.trim().length < 2) erros.push({ campo: 'empresa.nome', mensagem: 'Escreva o nome da empresa.' })
      if (d.empresa.vendePor.length === 0) erros.push({ campo: 'empresa.vendePor', mensagem: 'Marque pelo menos uma opção.' })
      if (d.nome.trim().length < 2) erros.push({ campo: 'nome', mensagem: 'Escreva seu nome.' })
      if (!emailValido(email)) erros.push({ campo: 'email', mensagem: 'Confira o e-mail. Exemplo: nome@exemplo.com' })
      if (!senhaValida(d.senha)) erros.push({ campo: 'senha', mensagem: 'Use 8 caracteres ou mais, com letra e número.' })
      if (erros.length) throw new ErroServico(422, 'Confira os campos destacados.', erros)
      const sal = criarSal()
      const senha = await derivarSenha(d.senha, sal)
      const banco = ler()
      if (banco.contas.some((c) => c.email === email)) throw new ErroServico(409, 'Já existe uma conta com este e-mail.', [{ campo: 'email', mensagem: 'Já existe uma conta com este e-mail.' }])
      const empresa: EmpresaGuardada = {
        id: proximoId(banco.empresas), dados: { ...d.empresa, nome: d.empresa.nome.trim() },
        clientes: [], produtos: [], pedidos: [], alterada: true, geradaEm: agora(),
      }
      const conta: Conta = { id: proximoId(banco.contas), nome: d.nome.trim(), email, perfil: 'Administrador', empresaId: empresa.id, sal, senha }
      banco.empresas.push(empresa)
      banco.contas.push(conta)
      gravar(banco)
      return abrirSessao(conta, empresa)
    },

    eu: () => consultar((e, c) => ({ usuario: usuarioDe(c), empresa: e.dados })),
    sair: () => localStorage.removeItem(CHAVE_SESSAO),
    temSessao: () => idSessao() !== null,
    salvarEmpresa: (dados: Empresa) => alterar((e, c) => {
      soAdministrador(c)
      if (dados.nome.trim().length < 2) throw new ErroServico(422, 'Confira os campos destacados.', [{ campo: 'nome', mensagem: 'Escreva o nome da empresa.' }])
      if (dados.vendePor.length === 0) throw new ErroServico(422, 'Confira os campos destacados.', [{ campo: 'vendePor', mensagem: 'Marque pelo menos uma opção.' }])
      e.dados = { ...dados, nome: dados.nome.trim() }
      return e.dados
    }),
    equipe: async () => {
      const banco = ler()
      const { empresa } = contexto(banco)
      return banco.contas.filter((c) => c.empresaId === empresa.id).map(usuarioDe)
    },

    clientes: {
      listar: (f = {}) => consultar((e) => {
        const busca = simplificar(f.busca ?? '')
        const digitos = busca.replace(/\D/g, '')
        const itens = e.clientes.map((c) => completar(e, c)).filter((c) =>
          !busca || simplificar(`${c.nome} ${c.email} ${c.endereco?.cidade ?? ''}`).includes(busca) ||
          (digitos.length > 3 && c.telefone.replace(/\D/g, '').includes(digitos)))
        return paginar(ordenar(itens, f.ordem ?? 'nome', (c, campo) => {
          switch (campo) {
            case 'criadoEm': return c.criadoEm
            case 'totalGasto': return c.totalGasto
            case 'totalPedidos': return c.totalPedidos
            case 'ultimoPedidoEm': return c.ultimoPedidoEm ?? ''
            default: return c.nome
          }
        }), f.pagina, f.porPagina)
      }),
      abrir: (id) => consultar((e) => ({
        ...completar(e, acharCliente(e, id)),
        pedidos: ordenar(e.pedidos.filter((p) => p.clienteId === id), '-criadoEm', (p) => p.criadoEm),
      })),
      criar: (d) => alterar((e) => {
        const v = validarCliente(e, d)
        const c: ClienteGuardado = {
          id: proximoId(e.clientes), nome: v.nome, email: v.email, telefone: v.telefone, endereco: v.endereco ?? null,
          ativo: true, observacoes: v.observacoes?.trim() ?? '', criadoEm: agora(),
        }
        e.clientes.push(c)
        return completar(e, c)
      }),
      salvar: (id, d) => alterar((e) => {
        const c = acharCliente(e, id)
        const v = validarCliente(e, d, c)
        Object.assign(c, {
          nome: v.nome, email: v.email, telefone: v.telefone,
          endereco: v.endereco === undefined ? c.endereco : v.endereco,
          ativo: v.ativo ?? c.ativo, observacoes: v.observacoes?.trim() ?? c.observacoes,
        })
        return completar(e, c)
      }),
      excluir: (id) => alterar((e, conta) => {
        soAdministrador(conta)
        const c = acharCliente(e, id)
        if (e.pedidos.some((p) => p.clienteId === id)) {
          c.ativo = false
          return { id, situacao: 'desativado' as const }
        }
        e.clientes = e.clientes.filter((x) => x.id !== id)
        return { id, situacao: 'excluido' as const }
      }),
    },

    produtos: {
      listar: (f = {}) => consultar((e) => {
        const busca = simplificar(f.busca ?? '')
        const itens = e.produtos.filter((p) =>
          (!f.categoria || p.categoria === f.categoria) &&
          (f.estoque !== 'baixo' || (p.ativo && p.variacoes.some((v) => v.estoque <= ESTOQUE_BAIXO))) &&
          (!busca || simplificar(`${p.nome} ${p.categoria} ${p.variacoes.map((v) => v.sku).join(' ')}`).includes(busca)))
        return paginar(ordenar(itens, f.ordem ?? 'nome', (p, campo) => {
          switch (campo) {
            case 'preco': return p.preco
            case 'estoque': return estoqueTotal(p)
            case 'categoria': return p.categoria
            case 'criadoEm': return p.id
            default: return p.nome
          }
        }), f.pagina, f.porPagina)
      }),
      abrir: (id) => consultar((e) => acharProduto(e, id)),
      criar: (d) => alterar((e) => {
        const p = montarProduto(e, d)
        e.produtos.push(p)
        return p
      }),
      salvar: (id, d) => alterar((e) => Object.assign(acharProduto(e, id), montarProduto(e, d, acharProduto(e, id)))),
      excluir: (id) => alterar((e, conta) => {
        soAdministrador(conta)
        const p = acharProduto(e, id)
        if (e.pedidos.some((x) => x.itens.some((i) => i.produtoId === id))) {
          p.ativo = false
          return { id, situacao: 'desativado' as const }
        }
        e.produtos = e.produtos.filter((x) => x.id !== id)
        return { id, situacao: 'excluido' as const }
      }),
      mudarEstoque: (sku, estoque) => alterar((e) => {
        if (!Number.isInteger(estoque) || estoque < 0 || estoque > 99_999) throw new ErroServico(422, 'O estoque precisa ser um número inteiro, de zero para cima.', [{ campo: 'estoque', mensagem: 'Use um número inteiro.' }])
        const achado = acharVariacao(e.produtos, sku)
        if (!achado) throw new ErroServico(404, 'Este item não existe mais.')
        achado.variacao.estoque = estoque
      }),
    },

    pedidos: {
      listar: (f = {}) => consultar((e) => {
        const busca = simplificar(f.busca ?? '')
        const itens = e.pedidos.filter((p) => {
          const dia = diaBrasilia(p.criadoEm)
          return (!f.status?.length || f.status.includes(p.status)) &&
            (!f.origem || p.origem === f.origem) &&
            (!f.clienteId || p.clienteId === f.clienteId) &&
            (!f.de || dia >= f.de) && (!f.ate || dia <= f.ate) &&
            (!busca || simplificar(`${p.codigo} ${p.cliente.nome}`).includes(busca))
        })
        return paginar(ordenar(itens, f.ordem ?? '-criadoEm', (p, campo) => {
          switch (campo) {
            case 'total': return p.total
            case 'codigo': return p.codigo
            case 'cliente': return p.cliente.nome
            default: return p.criadoEm
          }
        }), f.pagina, f.porPagina)
      }),
      abrir: (id) => consultar((e) => acharPedido(e, id)),
      criar: (d) => alterar((e, conta) => {
        const cliente = acharCliente(e, d.clienteId)
        if (!cliente.ativo) throw new ErroServico(422, 'Este cliente está desativado.', [{ campo: 'clienteId', mensagem: 'Reative o cliente antes de criar o pedido.' }])
        return criarPedido(e, {
          cliente, itens: d.itens, cupom: d.cupom ?? null, pagamento: d.pagamento, observacoes: d.observacoes ?? '',
          origem: 'painel', por: conta.nome,
        })
      }),
      mudarStatus: (id, status: StatusPedido) => alterar((e, conta) => {
        const p = acharPedido(e, id)
        if (!podeMudarStatus(p.status, status)) throw new ErroServico(409, 'O pedido já mudou de situação. Atualize a página e confira.')
        p.status = status
        p.pagamento.situacao = situacaoAposStatus(p.pagamento.situacao, status)
        p.historico.push({ status, em: agora(), por: conta.nome })
        if (status === 'Cancelado') {
          for (const item of p.itens) {
            const achado = acharVariacao(e.produtos, item.sku)
            if (achado) achado.variacao.estoque += item.quantidade - (e.faltas?.[`${p.codigo}:${item.sku}`] ?? 0)
          }
        }
        return p
      }),
    },

    resumo: (dias) => consultar((e) => calcularResumo({ pedidos: e.pedidos, clientes: e.clientes, produtos: e.produtos, dias, hoje: new Date() })),

    simularPedidoDaLoja: () => alterar((e) => {
      const sortear = <T,>(lista: T[]): T | undefined => lista[Math.floor(Math.random() * lista.length)]
      const livres = e.produtos.filter((p) => p.ativo).flatMap((p) => p.variacoes.filter((v) => v.estoque > 0))
      const cliente = sortear(e.clientes.filter((c) => c.ativo && c.email !== ''))
      const primeira = sortear(livres)
      if (!cliente || !primeira) throw new ErroServico(409, 'Não há cliente ativo ou item em estoque para simular uma compra.')
      const segunda = Math.random() < 0.5 ? sortear(livres.filter((v) => v.sku !== primeira.sku)) : undefined
      return criarPedido(e, {
        cliente, itens: [primeira, ...(segunda ? [segunda] : [])].map((v) => ({ sku: v.sku, quantidade: 1 })),
        cupom: Math.random() < 0.3 ? 'PRIMEIRA10' : null, pagamento: sortear<FormaPagamento>(['pix', 'pix', 'cartao']) ?? 'pix',
        pago: true, origem: 'loja', por: 'Loja',
      })
    }),

    receberPedidoDaLoja: (fragmento) => alterar((e) => {
      if (e.id !== ID_NUCLEO) throw new ErroServico(403, 'Este pedido é da loja Núcleo, e você está em outra empresa.')
      return receber(e, fragmento)
    }),

    carregarExemplos: () => alterar((e, conta) => {
      soAdministrador(conta)
      Object.assign(e, dadosDeExemplo(), { faltas: {} })
    }),
  }
}

