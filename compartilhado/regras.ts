// Regras de negócio da Núcleo, iguais na loja, no painel e na API.
// Código puro: não usa nada exclusivo de Node nem do navegador.
import type {
  FormaPagamento,
  ItemPedido,
  Pedido,
  PedidoCompartilhado,
  Produto,
  SituacaoPagamento,
  StatusPedido,
  Totais,
  Variacao,
} from './tipos.js'

// ------------------------------------------------------------------ dinheiro

/** Converte reais (89.9) em centavos inteiros (8990). */
export function paraCentavos(reais: number): number {
  return Math.round(Number((reais * 100).toFixed(4)))
}

export function paraReais(centavos: number): number {
  return Math.round(centavos) / 100
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 89.9 vira "R$ 89,90". */
export function formatarMoeda(reais: number): string {
  return moeda.format(reais)
}

// ---------------------------------------------------------- cupom, frete, Pix

export const CUPONS: Readonly<Record<string, { percentual: number }>> = {
  PRIMEIRA10: { percentual: 10 },
}
export const PERCENTUAL_PIX = 5
export const FRETE_CENTAVOS = 2490
export const FRETE_GRATIS_CENTAVOS = 29900
export const QUANTIDADE_MAXIMA_POR_ITEM = 10
export const ESTOQUE_BAIXO = 3
/** Cor usada quando a opção não tem um tom próprio (sabor, volume, porção). */
export const HEX_PADRAO = '#8a8494'

export function normalizarCupom(cupom: string | null | undefined): string | null {
  const limpo = (cupom ?? '').trim().toUpperCase()
  return limpo === '' ? null : limpo
}

export function cupomValido(cupom: string | null | undefined): boolean {
  const codigo = normalizarCupom(cupom)
  return codigo !== null && Object.hasOwn(CUPONS, codigo)
}

export interface TotaisCentavos {
  subtotal: number
  desconto: number
  descontoPix: number
  frete: number
  total: number
}

function porcento(centavos: number, percentual: number): number {
  return Math.round((centavos * percentual) / 100)
}

/** Conta oficial, toda em centavos. Cupom desconhecido é ignorado; valide antes com `cupomValido`. */
export function calcularCentavos(entrada: {
  itens: { precoCentavos: number; quantidade: number }[]
  cupom?: string | null
  pagamento: FormaPagamento
}): TotaisCentavos {
  const subtotal = entrada.itens.reduce((soma, i) => soma + i.precoCentavos * i.quantidade, 0)
  const codigo = normalizarCupom(entrada.cupom)
  const regra = codigo !== null && Object.hasOwn(CUPONS, codigo) ? CUPONS[codigo] : undefined
  const desconto = regra ? porcento(subtotal, regra.percentual) : 0
  const comDesconto = subtotal - desconto
  // O desconto do Pix não entra na conta do frete grátis.
  const descontoPix = entrada.pagamento === 'pix' ? porcento(comDesconto, PERCENTUAL_PIX) : 0
  const frete = subtotal === 0 || comDesconto >= FRETE_GRATIS_CENTAVOS ? 0 : FRETE_CENTAVOS
  return { subtotal, desconto, descontoPix, frete, total: comDesconto - descontoPix + frete }
}

/** A mesma conta, com entrada e saída em reais. */
export function calcularTotais(entrada: {
  itens: { preco: number; quantidade: number }[]
  cupom?: string | null
  pagamento: FormaPagamento
}): Totais {
  const c = calcularCentavos({
    itens: entrada.itens.map((i) => ({ precoCentavos: paraCentavos(i.preco), quantidade: i.quantidade })),
    cupom: entrada.cupom ?? null,
    pagamento: entrada.pagamento,
  })
  return {
    subtotal: paraReais(c.subtotal),
    desconto: paraReais(c.desconto),
    descontoPix: paraReais(c.descontoPix),
    frete: paraReais(c.frete),
    total: paraReais(c.total),
  }
}

/** Quanto falta, em reais, para o frete grátis (0 quando já é grátis). */
export function faltaParaFreteGratis(subtotal: number, desconto: number): number {
  return paraReais(Math.max(0, FRETE_GRATIS_CENTAVOS - (paraCentavos(subtotal) - paraCentavos(desconto))))
}

// -------------------------------------------------------------------- status

export const STATUS_EM_ORDEM = ['Pendente', 'Pago', 'Separacao', 'Enviado', 'Entregue'] as const
export const TODOS_STATUS: readonly StatusPedido[] = [...STATUS_EM_ORDEM, 'Cancelado']

export const ROTULO_STATUS: Readonly<Record<StatusPedido, string>> = {
  Pendente: 'Aguardando pagamento',
  Pago: 'Pago',
  Separacao: 'Em separação',
  Enviado: 'Enviado',
  Entregue: 'Entregue',
  Cancelado: 'Cancelado',
}

export const ROTULO_PAGAMENTO: Readonly<Record<FormaPagamento, string>> = {
  pix: 'Pix',
  cartao: 'Cartão',
  boleto: 'Boleto',
}

export function proximoStatus(atual: StatusPedido): StatusPedido | null {
  const i = STATUS_EM_ORDEM.findIndex((s) => s === atual)
  return i === -1 ? null : (STATUS_EM_ORDEM[i + 1] ?? null)
}

export function podeCancelar(atual: StatusPedido): boolean {
  return atual === 'Pendente' || atual === 'Pago' || atual === 'Separacao'
}

/** Um passo por vez, ou cancelamento até a separação. */
export function podeMudarStatus(de: StatusPedido, para: StatusPedido): boolean {
  return para === 'Cancelado' ? podeCancelar(de) : proximoStatus(de) === para
}

/** Situação do pagamento depois que o pedido muda de status. */
export function situacaoAposStatus(atual: SituacaoPagamento, novo: StatusPedido): SituacaoPagamento {
  if (novo === 'Pago') return 'aprovado'
  if (novo === 'Cancelado') return atual === 'aprovado' ? 'estornado' : 'recusado'
  return atual
}

/** Pendente e Cancelado não entram no faturamento. */
export function contaNoFaturamento(status: StatusPedido): boolean {
  return status !== 'Pendente' && status !== 'Cancelado'
}

// ---------------------------------------------------------- código do pedido

const LETRAS_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // sem 0, O, 1 e I

/** `aleatorio` devolve um número de 0 a 1 (exclusivo); sem ele usa o gerador seguro. */
export function gerarCodigoPedido(aleatorio?: () => number): string {
  let corpo = ''
  if (aleatorio) {
    for (let i = 0; i < 6; i++) corpo += LETRAS_CODIGO.charAt(Math.floor(aleatorio() * LETRAS_CODIGO.length))
  } else {
    // São 32 letras, então o resto da divisão de um byte não favorece nenhuma.
    for (const byte of crypto.getRandomValues(new Uint8Array(6))) corpo += LETRAS_CODIGO.charAt(byte % 32)
  }
  return `NC-${corpo}`
}

export function codigoPedidoValido(codigo: string): boolean {
  return /^NC-[A-HJ-NP-Z2-9]{6}$/.test(codigo)
}

// ---------------------------------------------------------------- validações

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const

export function soDigitos(texto: string): string {
  return texto.replace(/\D/g, '')
}

export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function emailValido(email: string): boolean {
  const e = email.trim()
  return e.length <= 160 && /^[^\s@<>"(),;:]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(e) && !e.includes('..')
}

/** DDD de 11 a 99 e 10 ou 11 dígitos; com 11, o número começa com 9. */
export function telefoneValido(telefone: string): boolean {
  return /^[1-9][1-9](9\d{8}|[2-9]\d{7})$/.test(soDigitos(telefone))
}

export function cepValido(cep: string): boolean {
  const d = soDigitos(cep)
  return d.length === 8 && d !== '00000000'
}

export function ufValida(uf: string): boolean {
  return (UFS as readonly string[]).includes(uf)
}

/** De 8 a 72 caracteres, com pelo menos uma letra e um número. */
export function senhaValida(senha: string): boolean {
  return senha.length >= 8 && senha.length <= 72 && /\p{L}/u.test(senha) && /\d/.test(senha)
}

export function formatarTelefone(telefone: string): string {
  const d = soDigitos(telefone).slice(0, 11)
  if (d.length < 10) return telefone.trim()
  const corte = d.length === 11 ? 7 : 6
  return `(${d.slice(0, 2)}) ${d.slice(2, corte)}-${d.slice(corte)}`
}

export function formatarCep(cep: string): string {
  const d = soDigitos(cep).slice(0, 8)
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : cep.trim()
}

/** "Órbita Azul" vira "orbita-azul". */
export function gerarSlug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

// ------------------------------------------------------------------ catálogo

export function acharVariacao(
  catalogo: readonly Produto[],
  sku: string,
): { produto: Produto; variacao: Variacao } | null {
  for (const produto of catalogo) {
    const variacao = produto.variacoes.find((v) => v.sku === sku)
    if (variacao) return { produto, variacao }
  }
  return null
}

/** Item do pedido com nome, imagem e preço tirados do catálogo. */
export function montarItem(produto: Produto, variacao: Variacao, quantidade: number): ItemPedido {
  const cor = produto.cores.find((c) => c.id === variacao.cor)
  return {
    produtoId: produto.id,
    slug: produto.slug,
    nome: produto.nome,
    sku: variacao.sku,
    cor: cor?.nome ?? variacao.cor,
    tamanho: variacao.tamanho,
    imagem: cor?.imagens[0] ?? '',
    quantidade,
    precoUnitario: produto.preco,
    total: paraReais(paraCentavos(produto.preco) * quantidade),
  }
}

/** Números que aparecem na ficha do cliente. */
export function resumirCliente(pedidos: readonly Pick<Pedido, 'status' | 'total' | 'criadoEm'>[]): {
  totalPedidos: number
  totalGasto: number
  ultimoPedidoEm: string | null
} {
  let gasto = 0
  let ultimo: string | null = null
  for (const p of pedidos) {
    if (contaNoFaturamento(p.status)) gasto += paraCentavos(p.total)
    if (ultimo === null || p.criadoEm > ultimo) ultimo = p.criadoEm
  }
  return { totalPedidos: pedidos.length, totalGasto: paraReais(gasto), ultimoPedidoEm: ultimo }
}

// ---------------------------------------------------- pagamento demonstrativo

/** Texto no lugar do Pix copia e cola. Não segue o padrão do Banco Central, então nenhum banco aceita. */
export function pixDemonstracao(codigo: string, total: number): string {
  return `PIX-DE-DEMONSTRACAO.NAO-PAGUE.${codigo}.${paraCentavos(total)}-CENTAVOS`
}

/** Linha só com zeros e o valor: nenhum banco reconhece. */
export function boletoDemonstracao(total: number): string {
  return `00000.00000 00000.000000 00000.000000 0 ${String(paraCentavos(total)).padStart(14, '0')}`
}

// ------------------------------------------------------- ligação loja → painel

export function codificarPedido(pedido: PedidoCompartilhado): string {
  let binario = ''
  for (const byte of new TextEncoder().encode(JSON.stringify(pedido))) binario += String.fromCharCode(byte)
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

function textoCurto(valor: unknown, maximo: number): valor is string {
  return typeof valor === 'string' && valor.trim() !== '' && valor.length <= maximo
}

/**
 * Lê o fragmento e confere o formato de cada campo; devolve null se algo estiver fora do combinado.
 * Preço e total não vêm no fragmento: quem recebe calcula pelo próprio catálogo.
 */
export function decodificarPedido(texto: string): PedidoCompartilhado | null {
  if (texto.length === 0 || texto.length > 8000 || !/^[\w-]+$/.test(texto)) return null
  let bruto: unknown
  try {
    const binario = atob(texto.replace(/-/g, '+').replace(/_/g, '/'))
    const bytes = Uint8Array.from(binario, (letra) => letra.charCodeAt(0))
    bruto = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return null
  }
  if (!ehObjeto(bruto) || !ehObjeto(bruto.cliente) || !Array.isArray(bruto.itens)) return null
  const { codigo, criadoEm, cliente, cupom, pagamento, pago } = bruto
  if (typeof codigo !== 'string' || !codigoPedidoValido(codigo)) return null
  if (typeof criadoEm !== 'string' || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(criadoEm)) return null
  if (Number.isNaN(Date.parse(criadoEm))) return null
  if (!textoCurto(cliente.nome, 120) || !textoCurto(cliente.cidade, 80)) return null
  if (typeof cliente.uf !== 'string' || !ufValida(cliente.uf)) return null
  if (pagamento !== 'pix' && pagamento !== 'cartao' && pagamento !== 'boleto') return null
  if (typeof pago !== 'boolean') return null
  if (cupom !== null && (typeof cupom !== 'string' || !cupomValido(cupom))) return null
  if (bruto.itens.length === 0 || bruto.itens.length > 30) return null

  const itens: PedidoCompartilhado['itens'] = []
  const vistos = new Set<string>()
  for (const item of bruto.itens as unknown[]) {
    if (!ehObjeto(item) || typeof item.sku !== 'string' || !/^[\w-]{3,40}$/.test(item.sku)) return null
    const q = item.quantidade
    if (typeof q !== 'number' || !Number.isInteger(q) || q < 1 || q > QUANTIDADE_MAXIMA_POR_ITEM) return null
    if (vistos.has(item.sku)) return null
    vistos.add(item.sku)
    itens.push({ sku: item.sku, quantidade: q })
  }
  return {
    codigo,
    criadoEm,
    cliente: { nome: cliente.nome.trim(), cidade: cliente.cidade.trim(), uf: cliente.uf },
    itens,
    cupom: normalizarCupom(cupom),
    pagamento,
    pago,
  }
}
