export type Linha = Record<string, unknown>

/** O mínimo que os repositórios usam. Serve para o banco e para uma transação aberta. */
export interface Consulta {
  consultar<T extends object = Linha>(sql: string, parametros?: unknown[]): Promise<T[]>
}

export interface Banco extends Consulta {
  /** Confirma se a função terminar; desfaz tudo se ela lançar erro. */
  transacao<T>(fazer: (tx: Consulta) => Promise<T>): Promise<T>
  /** Vários comandos de uma vez, sem parâmetros e tudo ou nada. Só para migrações. */
  executarScript(sql: string): Promise<void>
  encerrar(): Promise<void>
}

/** Conflito entre transações simultâneas que se resolve tentando de novo. */
export function podeTentarDeNovo(erro: unknown): boolean {
  return (
    typeof erro === 'object' && erro !== null && 'code' in erro && (erro.code === '40P01' || erro.code === '40001')
  )
}
