import type { Empresa } from '../../compartilhado/tipos.js'

export type Segmento = Empresa['segmento']

interface Opcao {
  nome: string
  plural: string
  /** Concordância: "Nova cor", "Novo sabor". */
  genero: 'a' | 'o'
  exemplos: string[]
}

export interface DefinicaoSegmento {
  id: Segmento
  nome: string
  resumo: string
  opcao1: Opcao
  opcao2: Opcao
  /** Só quando a primeira opção tem uma cor de verdade para mostrar. */
  temTom: boolean
  categorias: string[]
  rotuloComposicao: string
  rotuloModelagem: string
  produtoExemplo: string
  precoExemplo: number
}

/** O ramo troca os nomes do sistema inteiro. Os dados guardados são os mesmos (cor e tamanho). */
export const SEGMENTOS: Record<Segmento, DefinicaoSegmento> = {
  moda: {
    id: 'moda',
    nome: 'Moda',
    resumo: 'Cada peça tem cor e tamanho, com estoque por combinação.',
    opcao1: { nome: 'Cor', plural: 'Cores', genero: 'a', exemplos: ['Preto', 'Branco', 'Roxo'] },
    opcao2: { nome: 'Tamanho', plural: 'Tamanhos', genero: 'o', exemplos: ['P', 'M', 'G', 'GG'] },
    temTom: true,
    categorias: ['Camisetas', 'Oversized', 'Regatas', 'Manga longa', 'Shorts', 'Acessórios'],
    rotuloComposicao: 'Composição',
    rotuloModelagem: 'Modelagem',
    produtoExemplo: 'Camiseta básica',
    precoExemplo: 89.9,
  },
  alimentacao: {
    id: 'alimentacao',
    nome: 'Alimentação',
    resumo: 'Cada item tem sabor e porção, com quantidade pronta por combinação.',
    opcao1: { nome: 'Sabor', plural: 'Sabores', genero: 'o', exemplos: ['Chocolate', 'Limão', 'Morango'] },
    opcao2: { nome: 'Porção', plural: 'Porções', genero: 'a', exemplos: ['Individual', 'Média', 'Família'] },
    temTom: false,
    categorias: ['Doces', 'Salgados', 'Bolos', 'Bebidas', 'Combos'],
    rotuloComposicao: 'Ingredientes',
    rotuloModelagem: 'Conservação',
    produtoExemplo: 'Torta gelada',
    precoExemplo: 42,
  },
  beleza: {
    id: 'beleza',
    nome: 'Beleza',
    resumo: 'Cada produto tem tom e volume, com estoque por combinação.',
    opcao1: { nome: 'Tom', plural: 'Tons', genero: 'o', exemplos: ['Rosado', 'Coral', 'Vinho'] },
    opcao2: { nome: 'Volume', plural: 'Volumes', genero: 'o', exemplos: ['30 ml', '50 ml', '100 ml'] },
    temTom: true,
    categorias: ['Maquiagem', 'Pele', 'Cabelo', 'Perfumes', 'Kits'],
    rotuloComposicao: 'Fórmula',
    rotuloModelagem: 'Modo de uso',
    produtoExemplo: 'Hidratante labial',
    precoExemplo: 36.5,
  },
  outro: {
    id: 'outro',
    nome: 'Outro',
    resumo: 'Cada produto tem modelo e tamanho. Serve para presentes, casa, papelaria e mais.',
    opcao1: { nome: 'Modelo', plural: 'Modelos', genero: 'o', exemplos: ['Clássico', 'Compacto', 'Especial'] },
    opcao2: { nome: 'Tamanho', plural: 'Tamanhos', genero: 'o', exemplos: ['Pequeno', 'Médio', 'Grande'] },
    temTom: false,
    categorias: ['Casa', 'Presentes', 'Papelaria', 'Eletrônicos', 'Outros'],
    rotuloComposicao: 'Material',
    rotuloModelagem: 'Detalhes',
    produtoExemplo: 'Luminária de mesa',
    precoExemplo: 120,
  },
}

export const novaOpcao = (o: Opcao) => `${o.genero === 'a' ? 'Nova' : 'Novo'} ${o.nome.toLowerCase()}`

export const EQUIPES: { id: Empresa['equipe']; nome: string }[] = [
  { id: 'so-eu', nome: 'Só eu' },
  { id: '2-5', nome: '2 a 5 pessoas' },
  { id: '6-20', nome: '6 a 20 pessoas' },
  { id: '20+', nome: 'Mais de 20' },
]

export const CANAIS: { id: Empresa['vendePor'][number]; nome: string; dica: string }[] = [
  { id: 'loja', nome: 'Loja virtual', dica: 'O pedido chega sozinho no painel.' },
  { id: 'whatsapp', nome: 'WhatsApp', dica: 'Você registra a conversa como pedido.' },
  { id: 'fisica', nome: 'Loja física', dica: 'Você lança a venda no balcão.' },
]
