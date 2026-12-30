import { z } from 'zod'
import {
  HEX_PADRAO,
  QUANTIDADE_MAXIMA_POR_ITEM,
  TODOS_STATUS,
  cepValido,
  emailValido,
  formatarCep,
  formatarTelefone,
  gerarSlug,
  normalizarCupom,
  normalizarEmail,
  senhaValida,
  telefoneValido,
  ufValida,
} from '../compartilhado/regras.js'
import type { StatusPedido } from '../compartilhado/tipos.js'
import { ErroApi } from './erros.js'

z.config(z.locales.pt())

/** Confere a entrada e devolve só os campos conhecidos. Erros saem por campo, em português. */
export function validar<S extends z.ZodType>(esquema: S, valor: unknown): z.output<S> {
  const r = esquema.safeParse(valor)
  if (r.success) return r.data
  const vistos = new Set<string>()
  const erros = r.error.issues
    .map((p) => ({ campo: p.path.join('.'), mensagem: p.message }))
    .filter((e) => !vistos.has(e.campo) && vistos.add(e.campo))
  throw new ErroApi(422, 'Confira os campos destacados.', erros)
}

const semNulo = (texto: string) => !texto.includes('\u0000')

function texto(oque: string, minimo: number, maximo: number) {
  return z
    .string({ error: `Informe ${oque}.` })
    .trim()
    .min(minimo, minimo <= 1 ? `Informe ${oque}.` : `Informe ${oque} com pelo menos ${minimo} letras.`)
    .max(maximo, `Use no máximo ${maximo} caracteres.`)
    .refine(semNulo, 'Este texto tem um caractere inválido.')
}

const textoLivre = (maximo: number) =>
  z
    .string({ error: 'Escreva um texto.' })
    .trim()
    .max(maximo, `Use no máximo ${maximo} caracteres.`)
    .refine(semNulo, 'Este texto tem um caractere inválido.')

const nome = texto('o nome', 2, 120)
const email = z
  .string({ error: 'Informe o e-mail.' })
  .refine(emailValido, 'Informe um e-mail válido, como nome@exemplo.com.')
  .transform(normalizarEmail)
const telefone = z
  .string({ error: 'Informe o telefone.' })
  .refine(telefoneValido, 'Informe o telefone com DDD, como (11) 90000-0000.')
  .transform(formatarTelefone)
const senhaNova = z
  .string({ error: 'Crie uma senha.' })
  .refine(senhaValida, 'Use de 8 a 72 caracteres, com pelo menos uma letra e um número.')

export const enderecoSchema = z.object(
  {
    cep: z.string({ error: 'Informe o CEP.' }).refine(cepValido, 'Informe um CEP com 8 números.').transform(formatarCep),
    rua: texto('a rua', 2, 160),
    numero: texto('o número', 1, 20),
    complemento: textoLivre(80).optional(),
    bairro: texto('o bairro', 2, 100),
    cidade: texto('a cidade', 2, 100),
    uf: z
      .string({ error: 'Escolha o estado.' })
      .transform((uf) => uf.trim().toUpperCase())
      .refine(ufValida, 'Escolha um estado válido.'),
  },
  { error: 'Informe o endereço.' },
)

export const entrarSchema = z.object({
  // Sem conferir o formato: a resposta para e-mail errado e senha errada é a mesma.
  email: z.string({ error: 'Informe o e-mail.' }).trim().min(1, 'Informe o e-mail.').max(200).refine(semNulo).transform(normalizarEmail),
  senha: z.string({ error: 'Informe a senha.' }).min(1, 'Informe a senha.').max(200),
})

export const empresaSchema = z.object(
  {
    nome: texto('o nome da empresa', 2, 120),
    segmento: z.enum(['moda', 'alimentacao', 'beleza', 'outro'], { error: 'Escolha o ramo da empresa.' }),
    vendePor: z
      .array(z.enum(['loja', 'whatsapp', 'fisica'], { error: 'Escolha uma opção da lista.' }), {
        error: 'Escolha por onde a empresa vende.',
      })
      .min(1, 'Escolha pelo menos uma opção.')
      .transform((lista) => [...new Set(lista)]),
    equipe: z.enum(['so-eu', '2-5', '6-20', '20+'], { error: 'Escolha o tamanho da equipe.' }),
  },
  { error: 'Informe os dados da empresa.' },
)

export const cadastroPainelSchema = z.object({ nome, email, senha: senhaNova, empresa: empresaSchema })
export const cadastroLojaSchema = z.object({ nome, email, telefone, senha: senhaNova })
export const contaSchema = z.object({ nome, telefone, endereco: enderecoSchema.nullish() })

export const clienteSchema = z.object({
  nome,
  email,
  telefone,
  endereco: enderecoSchema.nullish().transform((e) => e ?? null),
  observacoes: textoLivre(1000).optional(),
  ativo: z.boolean({ error: 'Escolha se o cliente está ativo.' }).optional(),
})

const itens = z
  .array(
    z.object({
      sku: texto('o produto', 1, 40),
      quantidade: z
        .number({ error: 'Informe a quantidade.' })
        .int('A quantidade precisa ser um número inteiro.')
        .min(1, 'A quantidade mínima é 1.')
        .max(QUANTIDADE_MAXIMA_POR_ITEM, `São no máximo ${QUANTIDADE_MAXIMA_POR_ITEM} unidades por item.`),
    }),
    { error: 'Informe os itens.' },
  )
  .min(1, 'Coloque pelo menos um item.')
  .max(30, 'São no máximo 30 itens diferentes por pedido.')
  .superRefine((lista, ctx) => {
    lista.forEach((item, i) => {
      if (lista.findIndex((outro) => outro.sku === item.sku) !== i) {
        ctx.addIssue({ code: 'custom', path: [i, 'sku'], message: 'Este item está repetido. Junte as quantidades.' })
      }
    })
  })

const calculo = {
  itens,
  cupom: textoLivre(40).nullish().transform(normalizarCupom),
  pagamento: z.enum(['pix', 'cartao', 'boleto'], { error: 'Escolha Pix, cartão ou boleto.' }),
}
export const calculoSchema = z.object(calculo)
export const pedidoLojaSchema = z.object({ ...calculo, endereco: enderecoSchema })
export const pedidoPainelSchema = z.object({
  ...calculo,
  clienteId: z.number({ error: 'Escolha o cliente.' }).int('Escolha o cliente.').positive('Escolha o cliente.').max(2_147_483_647, 'Escolha o cliente.'),
  observacoes: textoLivre(1000).optional(),
})
export type CalculoValidado = z.output<typeof calculoSchema>
export type PedidoLojaValidado = z.output<typeof pedidoLojaSchema>
export type PedidoPainelValidado = z.output<typeof pedidoPainelSchema>

export const chaveIdempotenciaSchema = z
  .string({ error: 'Envie o cabeçalho Idempotency-Key.' })
  .regex(/^[\w.:-]{8,100}$/, 'Idempotency-Key precisa ter de 8 a 100 letras, números ou hifens.')

export const simularSchema = z.object({
  resultado: z.enum(['aprovado', 'recusado'], { error: 'Escolha aprovado ou recusado.' }),
})
export const statusSchema = z.object({
  status: z.enum(TODOS_STATUS as [StatusPedido, ...StatusPedido[]], { error: 'Escolha um status válido.' }),
})

// Teto que mantém a soma de um pedido cheio dentro do inteiro do banco.
const dinheiro = z
  .number({ error: 'Informe o preço.' })
  .positive('O preço precisa ser maior que zero.')
  .max(50_000, 'O preço máximo é R$ 50.000,00.')
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use no máximo duas casas decimais.')
const estoque = z
  .number({ error: 'Informe o estoque.' })
  .int('O estoque precisa ser um número inteiro.')
  .min(0, 'O estoque não pode ser negativo.')
  .max(99_999, 'O estoque máximo é 99.999.')
const sku = z
  .string({ error: 'Informe o SKU.' })
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,40}$/, 'Use de 3 a 40 letras sem acento, números ou hifens.')

export const produtoSchema = z
  .object({
    nome,
    categoria: texto('a categoria', 2, 60),
    preco: dinheiro,
    precoAntigo: dinheiro.nullish().transform((v) => v ?? null),
    selo: z.enum(['NOVO', 'OFERTA'], { error: 'Escolha um selo da lista.' }).nullish().transform((v) => v ?? null),
    descricao: textoLivre(1000).default(''),
    composicao: textoLivre(200).default(''),
    modelagem: textoLivre(100).default(''),
    cores: z
      .array(
        z
          .object({
            id: textoLivre(40).optional(),
            nome: texto('o nome da cor', 1, 40),
            hex: z.string().regex(/^#[0-9a-f]{6}$/i, 'Use uma cor como #5b21b6.').default(HEX_PADRAO),
            imagens: z
              .array(
                // Só caminho do próprio site ou https: nada de javascript: ou data:.
                z.string().max(500, 'Endereço muito longo.').regex(/^(\/(?!\/)|https:\/\/)[^\s"'<>\\]+$/, 'Use um endereço https.'),
              )
              .max(8, 'São no máximo 8 imagens por cor.')
              .default([]),
          })
          .transform((cor) => ({ ...cor, id: cor.id || gerarSlug(cor.nome) || 'opcao' })),
        { error: 'Informe as cores.' },
      )
      .min(1, 'Coloque pelo menos uma cor.')
      .max(20, 'São no máximo 20 cores.'),
    tamanhos: z
      .array(texto('o tamanho', 1, 20), { error: 'Informe os tamanhos.' })
      .min(1, 'Coloque pelo menos um tamanho.')
      .max(20, 'São no máximo 20 tamanhos.'),
    variacoes: z
      .array(
        z.object({
          sku: z.preprocess((v) => (v === '' || v === null ? undefined : v), sku.optional()),
          cor: texto('a cor', 1, 40),
          tamanho: texto('o tamanho', 1, 20),
          estoque,
        }),
        { error: 'Informe o estoque de cada opção.' },
      )
      .min(1, 'Coloque pelo menos uma opção de cor e tamanho.')
      .max(200, 'São no máximo 200 opções por produto.'),
    ativo: z.boolean({ error: 'Escolha se o produto está ativo.' }).optional(),
  })
  .superRefine((p, ctx) => {
    const erro = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message })
    if (p.precoAntigo !== null && p.precoAntigo <= p.preco) {
      erro(['precoAntigo'], 'O preço antigo precisa ser maior que o atual.')
    }
    const repetido = (lista: string[]) => lista.findIndex((v, i) => lista.indexOf(v) !== i)
    const cores = p.cores.map((c) => c.id)
    const corRepetida = repetido(cores)
    if (corRepetida >= 0) erro(['cores', corRepetida, 'nome'], 'Esta cor está repetida.')
    const tamanhoRepetido = repetido(p.tamanhos)
    if (tamanhoRepetido >= 0) erro(['tamanhos', tamanhoRepetido], 'Este tamanho está repetido.')
    const pares = p.variacoes.map((v) => `${v.cor}\n${v.tamanho}`)
    const skus = p.variacoes.map((v) => v.sku)
    p.variacoes.forEach((v, i) => {
      if (!cores.includes(v.cor)) erro(['variacoes', i, 'cor'], 'Esta cor não está na lista de cores.')
      if (!p.tamanhos.includes(v.tamanho)) erro(['variacoes', i, 'tamanho'], 'Este tamanho não está na lista de tamanhos.')
      if (pares.indexOf(`${v.cor}\n${v.tamanho}`) !== i) erro(['variacoes', i, 'tamanho'], 'Esta combinação está repetida.')
      if (v.sku && skus.indexOf(v.sku) !== i) erro(['variacoes', i, 'sku'], 'Este SKU está repetido.')
    })
  })
export type ProdutoValidado = z.output<typeof produtoSchema>

export const estoqueSchema = z.object({ sku, estoque })

// ------------------------------------------------------------------- consultas

const inteiro = (padrao: number, maximo: number) =>
  z.coerce.number({ error: 'Use um número.' }).int('Use um número inteiro.').min(1, 'O mínimo é 1.').max(maximo, `O máximo é ${maximo}.`).default(padrao)

const ligado = z.enum(['true', 'false'], { error: 'Use true ou false.' }).transform((v) => v === 'true').optional()
const dia = z.iso.date({ error: 'Use uma data como 2026-07-31.' }).optional()

function ordem<const C extends readonly [string, ...string[]]>(campos: C, padrao: C[number] | `-${C[number]}`) {
  return z
    .string()
    .default(padrao)
    .transform((valor, ctx): { campo: C[number]; decrescente: boolean } => {
      const decrescente = valor.startsWith('-')
      const campo = campos.find((c) => c === (decrescente ? valor.slice(1) : valor))
      if (campo) return { campo, decrescente }
      ctx.addIssue({ code: 'custom', message: `Ordene por: ${campos.join(', ')}. Use - na frente para inverter.` })
      return z.NEVER
    })
}

const lista = {
  pagina: inteiro(1, 100_000),
  porPagina: inteiro(20, 200),
  busca: textoLivre(100).default(''),
}

export const listaClientesSchema = z.object({
  ...lista,
  ordem: ordem(['nome', 'criadoEm', 'totalGasto', 'totalPedidos', 'ultimoPedidoEm'], 'nome'),
  ativo: ligado,
})
export const listaProdutosSchema = z.object({
  ...lista,
  ordem: ordem(['nome', 'preco', 'estoque', 'criadoEm', 'categoria'], 'nome'),
  categoria: textoLivre(60).optional(),
  estoque: z.enum(['baixo'], { error: 'Use estoque=baixo.' }).optional(),
  ativo: ligado,
})
export const listaPedidosSchema = z.object({
  ...lista,
  ordem: ordem(['criadoEm', 'total', 'codigo', 'cliente'], '-criadoEm'),
  status: z
    .string()
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(z.enum(TODOS_STATUS as [StatusPedido, ...StatusPedido[]], { error: 'Este status não existe.' })))
    .optional(),
  origem: z.enum(['loja', 'painel'], { error: 'Use loja ou painel.' }).optional(),
  clienteId: z.coerce.number({ error: 'Use um número.' }).int().positive().max(2_147_483_647).optional(),
  de: dia,
  ate: dia,
})
export type FiltroClientes = z.output<typeof listaClientesSchema>
export type FiltroProdutos = z.output<typeof listaProdutosSchema>
export type FiltroPedidos = z.output<typeof listaPedidosSchema>

export const resumoSchema = z.object({
  dias: z
    .enum(['7', '30', '90'], { error: 'Escolha 7, 30 ou 90 dias.' })
    .default('30')
    .transform((d) => Number(d) as 7 | 30 | 90),
})

/** Id vindo do endereço. Fora do formato, é tratado como registro que não existe. */
export function lerId(valor: string): number | null {
  const id = /^\d{1,10}$/.test(valor) ? Number(valor) : 0
  return id > 0 && id <= 2_147_483_647 ? id : null
}
