import catalogo from '../../compartilhado/catalogo.json'
import { gerarExemplos } from '../../compartilhado/exemplos.js'
import { diaBrasilia } from '../../compartilhado/resumo.js'
import type { Cliente, Empresa, Pedido, Produto, Usuario } from '../../compartilhado/tipos.js'
import { ErroServico } from './contrato'

/** Mude quando o formato guardado mudar: dados de outra versão são trocados por novos. */
const VERSAO = 1
export const CHAVE_DADOS = 'gestao:dados'
export const CHAVE_COPIA = 'gestao:dados-com-problema'
export const ID_NUCLEO = 1

/** Totais do cliente não são guardados: saem sempre dos pedidos. */
export type ClienteGuardado = Omit<Cliente, 'totalPedidos' | 'totalGasto' | 'ultimoPedidoEm'>

export interface EmpresaGuardada {
  id: number
  dados: Empresa
  clientes: ClienteGuardado[]
  produtos: Produto[]
  pedidos: Pedido[]
  /** Falso enquanto ninguém mexeu: nesse caso os exemplos são refeitos a cada dia, com datas novas. */
  alterada: boolean
  geradaEm: string
  /** Unidades que faltavam quando um pedido da loja chegou por link, por "pedido:sku". Não voltam ao estoque no cancelamento. */
  faltas?: Record<string, number>
}
export interface Conta extends Usuario { empresaId: number; sal: string; senha: string }
export interface Banco { versao: number; contas: Conta[]; empresas: EmpresaGuardada[] }

/** Avisos do armazenamento que a tela mostra uma vez. */
export const situacao = { recuperado: false }

// Derivação de "nucleo123", a senha pública das contas de exemplo.
const SENHA_EXEMPLO = { sal: 'nucleo-demonstracao', senha: '16427ee855351eac55f032254b2679d4076d7913778865980c6bae24f9a36ef6' }

export function dadosDeExemplo(hoje = new Date()): Pick<EmpresaGuardada, 'clientes' | 'produtos' | 'pedidos' | 'alterada' | 'geradaEm'> {
  const produtos = structuredClone(catalogo) as Produto[]
  const { clientes, pedidos } = gerarExemplos({ catalogo: produtos, hoje })
  return {
    clientes: clientes.map(({ totalPedidos: _p, totalGasto: _g, ultimoPedidoEm: _u, ...c }) => c),
    produtos,
    pedidos,
    alterada: false,
    geradaEm: hoje.toISOString(),
  }
}

function criarBanco(): Banco {
  return {
    versao: VERSAO,
    contas: [
      { id: 1, nome: 'Equipe Núcleo', email: 'demo@nucleo.com', perfil: 'Administrador', empresaId: ID_NUCLEO, ...SENHA_EXEMPLO },
      { id: 2, nome: 'Operação Núcleo', email: 'operador@nucleo.com', perfil: 'Operador', empresaId: ID_NUCLEO, ...SENHA_EXEMPLO },
    ],
    empresas: [{
      id: ID_NUCLEO,
      dados: { nome: 'Núcleo', segmento: 'moda', vendePor: ['loja', 'whatsapp'], equipe: '2-5' },
      ...dadosDeExemplo(),
    }],
  }
}

const temCampos = (v: unknown, campos: Record<string, string>): boolean =>
  typeof v === 'object' && v !== null &&
  Object.entries(campos).every(([k, tipo]) => {
    const valor = (v as Record<string, unknown>)[k]
    return tipo === 'lista' ? Array.isArray(valor) : typeof valor === tipo
  })

/** Confere o suficiente para nenhuma tela quebrar com dados estragados ou editados à mão. */
function bancoValido(v: unknown): v is Banco {
  if (!temCampos(v, { versao: 'number', contas: 'lista', empresas: 'lista' })) return false
  const b = v as Banco
  return b.versao === VERSAO &&
    b.contas.every((c) => temCampos(c, { id: 'number', nome: 'string', email: 'string', perfil: 'string', empresaId: 'number', sal: 'string', senha: 'string' })) &&
    b.empresas.some((e) => e?.id === ID_NUCLEO) &&
    b.empresas.every((e) =>
      temCampos(e, { id: 'number', dados: 'object', clientes: 'lista', produtos: 'lista', pedidos: 'lista', geradaEm: 'string' }) &&
      temCampos(e.dados, { nome: 'string', segmento: 'string', vendePor: 'lista', equipe: 'string' }) &&
      e.clientes.every((c) => temCampos(c, { id: 'number', nome: 'string', email: 'string', telefone: 'string', criadoEm: 'string' })) &&
      e.produtos.every((p) => temCampos(p, { id: 'number', nome: 'string', preco: 'number', cores: 'lista', tamanhos: 'lista', variacoes: 'lista' })) &&
      e.pedidos.every((p) => temCampos(p, { id: 'number', codigo: 'string', status: 'string', itens: 'lista', historico: 'lista', pagamento: 'object', cliente: 'object', total: 'number', criadoEm: 'string' })))
}

export function gravar(banco: Banco): void {
  try {
    localStorage.setItem(CHAVE_DADOS, JSON.stringify(banco))
  } catch {
    throw new ErroServico(500, 'O navegador não deixou salvar. Libere o armazenamento deste site ou saia da janela anônima.')
  }
}

/** Lê do armazenamento a cada operação, então duas abas abertas enxergam os mesmos dados. */
export function ler(): Banco {
  let texto: string | null = null
  try { texto = localStorage.getItem(CHAVE_DADOS) } catch { /* armazenamento bloqueado: segue com os exemplos */ }
  if (texto !== null) {
    let lido: unknown = null
    try { lido = JSON.parse(texto) } catch { /* tratado como inválido */ }
    if (bancoValido(lido)) {
      const nucleo = lido.empresas.find((e) => e.id === ID_NUCLEO)
      if (nucleo && !nucleo.alterada && diaBrasilia(nucleo.geradaEm) !== diaBrasilia(new Date())) {
        Object.assign(nucleo, dadosDeExemplo())
        gravar(lido)
      }
      return lido
    }
    // Guarda o que estava lá antes de recomeçar, para nada sumir sem deixar cópia.
    situacao.recuperado = true
    try { localStorage.setItem(CHAVE_COPIA, texto) } catch { /* sem espaço para a cópia */ }
  }
  const novo = criarBanco()
  gravar(novo)
  return novo
}
