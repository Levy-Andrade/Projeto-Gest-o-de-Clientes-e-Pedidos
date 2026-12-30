// Clientes e pedidos fictícios. A mesma data de hoje gera sempre o mesmo resultado.
import type { Cliente, Endereco, FormaPagamento, Pedido, Produto, StatusPedido } from './tipos.js'
import {
  STATUS_EM_ORDEM,
  boletoDemonstracao,
  calcularTotais,
  gerarCodigoPedido,
  montarItem,
  pixDemonstracao,
  resumirCliente,
} from './regras.js'
import { diaBrasilia } from './resumo.js'

const DIA_MS = 86_400_000
const HORA_MS = 3_600_000

/** Gerador simples com semente (mulberry32). Só para dados de exemplo, nunca para segurança. */
export function criarSorteio(semente: number): () => number {
  let a = semente >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

type Pessoa = [nome: string, usuario: string, ddd: string, cidade: string, uf: string, bairro: string, rua: string]

// O primeiro é a conta de demonstração da loja (cliente@exemplo.com).
const PESSOAS: Pessoa[] = [
  ['Marina Alves', 'cliente', '11', 'São Paulo', 'SP', 'Vila Exemplo', 'Rua das Amostras'],
  ['Rafael Nogueira', 'rafael.nogueira', '21', 'Rio de Janeiro', 'RJ', 'Jardim Modelo', 'Rua do Teste'],
  ['Camila Duarte', 'camila.duarte', '31', 'Belo Horizonte', 'MG', 'Vila Exemplo', 'Rua do Ensaio'],
  ['Tiago Ferraz', 'tiago.ferraz', '41', 'Curitiba', 'PR', 'Bairro Modelo', 'Avenida das Amostras'],
  ['Beatriz Lemos', 'beatriz.lemos', '51', 'Porto Alegre', 'RS', 'Jardim Exemplo', 'Rua do Rascunho'],
  ['Diego Sampaio', 'diego.sampaio', '71', 'Salvador', 'BA', 'Vila Modelo', 'Rua do Protótipo'],
  ['Larissa Prado', 'larissa.prado', '81', 'Recife', 'PE', 'Bairro Exemplo', 'Rua das Amostras'],
  ['Henrique Bastos', 'henrique.bastos', '85', 'Fortaleza', 'CE', 'Jardim Modelo', 'Avenida do Teste'],
  ['Patrícia Moura', 'patricia.moura', '61', 'Brasília', 'DF', 'Setor Exemplo', 'Quadra do Ensaio'],
  ['Lucas Teixeira', 'lucas.teixeira', '19', 'Campinas', 'SP', 'Vila Modelo', 'Rua do Rascunho'],
  ['Fernanda Rocha', 'fernanda.rocha', '48', 'Florianópolis', 'SC', 'Bairro Modelo', 'Rua do Protótipo'],
  ['Gustavo Peixoto', 'gustavo.peixoto', '62', 'Goiânia', 'GO', 'Setor Modelo', 'Rua do Teste'],
  ['Aline Siqueira', 'aline.siqueira', '27', 'Vitória', 'ES', 'Jardim Exemplo', 'Rua do Ensaio'],
  ['Bruno Cardoso', 'bruno.cardoso', '91', 'Belém', 'PA', 'Vila Exemplo', 'Avenida das Amostras'],
]

const OBSERVACOES: Readonly<Record<number, string>> = {
  3: 'Prefere receber à tarde.',
  6: 'Compra para presente. Enviar sem nota de preço.',
  10: 'Pediu aviso quando a Oversized Gravidade areia P voltar.',
}

const STATUS_GARANTIDOS: Readonly<Record<number, StatusPedido>> = {
  1: 'Pendente',
  2: 'Pago',
  3: 'Separacao',
  4: 'Pago',
  5: 'Pendente',
  6: 'Separacao',
  7: 'Enviado',
  14: 'Cancelado',
}

function sortearStatus(idadeDias: number, sorteio: () => number): StatusPedido {
  const s = sorteio()
  if (idadeDias < 1.5) return s < 0.45 ? 'Pendente' : s < 0.8 ? 'Pago' : 'Separacao'
  if (idadeDias < 4) return s < 0.15 ? 'Pendente' : s < 0.35 ? 'Pago' : s < 0.7 ? 'Separacao' : 'Enviado'
  if (idadeDias < 10) return s < 0.08 ? 'Cancelado' : s < 0.6 ? 'Enviado' : 'Entregue'
  return s < 0.08 ? 'Cancelado' : 'Entregue'
}

export interface Exemplos {
  clientes: Cliente[]
  pedidos: Pedido[]
}

/** Pedidos em ordem de criação, com id a partir de 1. O estoque do catálogo já é o que sobrou. */
export function gerarExemplos(entrada: {
  catalogo: readonly Produto[]
  hoje: Date
  quantidade?: number
  semente?: number
}): Exemplos {
  const { catalogo, hoje, quantidade = 60, semente = 2 } = entrada
  const sorteio = criarSorteio(semente)
  const agora = hoje.getTime()
  // Meia-noite de hoje em Brasília; os horários comerciais são somados a ela.
  const meiaNoite = Date.parse(`${diaBrasilia(hoje)}T03:00:00Z`)

  const datas: number[] = []
  for (let i = 0; i < quantidade; i++) {
    // O expoente abaixo de 1 aproxima os pedidos de hoje: é a curva crescente suave.
    const fracao = Math.pow((i + 0.5) / quantidade, 0.6)
    const diasAtras = Math.floor((1 - fracao) * 89)
    const hora = 8 + sorteio() * 14
    const quando = meiaNoite - diasAtras * DIA_MS + hora * HORA_MS
    // Nada no futuro: o que cairia depois de agora vai para o mesmo horário de ontem.
    datas.push(quando > agora - 10 * 60_000 ? quando - DIA_MS : quando)
  }
  datas.sort((a, b) => a - b)

  const codigos = new Set<string>()
  const donos: number[] = []
  const pedidos: Pedido[] = datas.map((criado, indice) => {
    // Os 14 clientes aparecem ao longo do tempo; depois disso, quem já comprou volta.
    const liberados = Math.min(PESSOAS.length, 4 + Math.floor((indice / quantidade) * 16))
    const jaCompraram = new Set(donos)
    const novo = Array.from({ length: liberados }, (_, n) => n).find((n) => !jaCompraram.has(n))
    const dono =
      novo !== undefined && (sorteio() < 0.5 || quantidade - indice <= PESSOAS.length - jaCompraram.size)
        ? novo
        : Math.floor(sorteio() * liberados)
    donos.push(dono)

    const linhas = 1 + Math.floor(sorteio() * sorteio() * 4)
    const itens = new Map<string, Pedido['itens'][number]>()
    for (let n = 0; n < linhas; n++) {
      const produto = catalogo[Math.floor(Math.pow(sorteio(), 1.35) * catalogo.length)]
      const variacao = produto?.variacoes[Math.floor(sorteio() * produto.variacoes.length)]
      if (!produto || !variacao || itens.has(variacao.sku)) continue
      itens.set(variacao.sku, montarItem(produto, variacao, sorteio() < 0.8 ? 1 : 2))
    }
    const lista = [...itens.values()]

    const p = sorteio()
    const forma: FormaPagamento = p < 0.55 ? 'pix' : p < 0.87 ? 'cartao' : 'boleto'
    const cupom = sorteio() < 0.2 ? 'PRIMEIRA10' : null
    const totais = calcularTotais({
      itens: lista.map((i) => ({ preco: i.precoUnitario, quantidade: i.quantidade })),
      cupom,
      pagamento: forma,
    })

    // Alguns lugares fixos, contados do fim, garantem que todo status apareça em qualquer data.
    const status = STATUS_GARANTIDOS[quantidade - indice] ?? sortearStatus((agora - criado) / DIA_MS, sorteio)
    let codigo = gerarCodigoPedido(sorteio)
    while (codigos.has(codigo)) codigo = gerarCodigoPedido(sorteio)
    codigos.add(codigo)

    const origem = sorteio() < 0.78 ? 'loja' : 'painel'
    const ultimoPasso =
      status === 'Cancelado' ? (sorteio() < 0.5 ? 0 : 1) : STATUS_EM_ORDEM.findIndex((s) => s === status)
    const passos: StatusPedido[] = STATUS_EM_ORDEM.slice(0, ultimoPasso + 1)
    if (status === 'Cancelado') passos.push('Cancelado')
    const pago = passos.includes('Pago')

    const pesos = passos.map((passo, n) => {
      if (n === 0) return 0
      const horas = passo === 'Pago' ? 0.1 + sorteio() * 3 : passo === 'Entregue' ? 60 + sorteio() * 70 : 10 + sorteio() * 20
      return horas * HORA_MS
    })
    // Em pedido recente os intervalos encolhem para caber até agora.
    const espaco = Math.min(1, ((agora - criado) * 0.9) / Math.max(1, pesos.reduce((a, b) => a + b, 0)))
    let relogio = criado
    const historico = passos.map((passo, n) => {
      relogio += (pesos[n] ?? 0) * espaco
      const por = n === 0 ? (origem === 'loja' ? 'Loja' : 'Equipe Núcleo') : passo === 'Pago' ? 'Pagamento' : 'Equipe Núcleo'
      return { status: passo, em: new Date(Math.round(relogio)).toISOString(), por }
    })

    const pessoa = PESSOAS[dono] as Pessoa
    return {
      id: indice + 1,
      codigo,
      origem,
      clienteId: dono + 1,
      cliente: { nome: pessoa[0], email: emailDe(pessoa), telefone: telefoneDe(pessoa, dono) },
      endereco: enderecoDe(pessoa, dono),
      itens: lista,
      ...totais,
      cupom,
      status,
      pagamento: {
        forma,
        situacao: status === 'Cancelado' ? (pago ? 'estornado' : 'recusado') : pago ? 'aprovado' : 'aguardando',
        provedor: 'demonstracao',
        ...(forma === 'pix' ? { pixCopiaECola: pixDemonstracao(codigo, totais.total) } : {}),
        ...(forma === 'boleto' ? { boletoLinha: boletoDemonstracao(totais.total) } : {}),
      },
      historico,
      observacoes: '',
      criadoEm: new Date(criado).toISOString(),
    }
  })

  const clientes: Cliente[] = PESSOAS.map((pessoa, n) => {
    const meus = pedidos.filter((p) => p.clienteId === n + 1)
    const primeiro = meus[0] ? Date.parse(meus[0].criadoEm) : agora - 30 * DIA_MS
    return {
      id: n + 1,
      nome: pessoa[0],
      email: emailDe(pessoa),
      telefone: telefoneDe(pessoa, n),
      endereco: enderecoDe(pessoa, n),
      ativo: true,
      observacoes: OBSERVACOES[n] ?? '',
      criadoEm: new Date(primeiro - Math.round((0.1 + sorteio() * 20) * HORA_MS)).toISOString(),
      ...resumirCliente(meus),
    }
  })

  return { clientes, pedidos }
}

function emailDe(pessoa: Pessoa): string {
  return `${pessoa[1]}@exemplo.com`
}

// Final 0000-00NN deixa claro que o número é inventado.
function telefoneDe(pessoa: Pessoa, n: number): string {
  return `(${pessoa[2]}) 90000-${String(n + 1).padStart(4, '0')}`
}

function enderecoDe(pessoa: Pessoa, n: number): Endereco {
  return {
    cep: `00000-${String(100 + n)}`,
    rua: pessoa[6],
    numero: String(10 * (n + 1)),
    bairro: pessoa[5],
    cidade: pessoa[3],
    uf: pessoa[4],
  }
}
