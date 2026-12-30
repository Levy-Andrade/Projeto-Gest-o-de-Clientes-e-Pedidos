import { gerarSlug } from '../../compartilhado/regras.js'

const trecho = (texto: string, n: number) => gerarSlug(texto).replace(/-/g, '').slice(0, n).toUpperCase()

/** "Camiseta Essencial", "Preto", "GG" vira "CE-PRE-GG". Se já existir, ganha um número no fim. */
export function sugerirSku(produto: string, opcao1: string, opcao2: string, usados: ReadonlySet<string>): string {
  const iniciais = gerarSlug(produto).split('-').filter((p) => p.length > 2).map((p) => p.charAt(0)).join('').slice(0, 4).toUpperCase()
  const base = [iniciais.length > 1 ? iniciais : trecho(produto, 3) || 'PRD', trecho(opcao1, 3) || 'UNI', trecho(opcao2, 4) || 'UN'].join('-')
  let sku = base
  for (let n = 2; usados.has(sku); n++) sku = `${base}-${n}`
  return sku
}
