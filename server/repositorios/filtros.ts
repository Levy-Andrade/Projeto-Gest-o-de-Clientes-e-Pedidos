import type { Lista } from '../../compartilhado/tipos.js'

/** Junta condições SQL e seus parâmetros. O texto SQL é sempre fixo no código; valor só entra como $n. */
export class Filtros {
  readonly valores: unknown[]
  private readonly partes: string[]

  constructor(empresaId: number, coluna: string) {
    this.valores = [empresaId]
    this.partes = [`${coluna} = $1`]
  }

  /** Cada `?` da condição vira o número do novo parâmetro. */
  e(condicao: string, valor?: unknown): this {
    if (valor !== undefined) this.valores.push(valor)
    this.partes.push(`(${condicao.replaceAll('?', `$${this.valores.length}`)})`)
    return this
  }

  get where(): string {
    return `WHERE ${this.partes.join(' AND ')}`
  }

  /** LIMIT e OFFSET com os parâmetros que faltavam. */
  pagina(pagina: number, porPagina: number): { sql: string; valores: unknown[] } {
    const n = this.valores.length
    return { sql: `LIMIT $${n + 1} OFFSET $${n + 2}`, valores: [...this.valores, porPagina, (pagina - 1) * porPagina] }
  }
}

/** Termo para ILIKE, com os curingas digitados pela pessoa neutralizados. */
export function contendo(busca: string): string {
  return `%${busca.replace(/[\\%_]/g, '\\$&')}%`
}

export function montarLista<T>(itens: T[], total: number, pagina: number, porPagina: number): Lista<T> {
  return { itens, pagina, porPagina, total, paginas: Math.max(1, Math.ceil(total / porPagina)) }
}
