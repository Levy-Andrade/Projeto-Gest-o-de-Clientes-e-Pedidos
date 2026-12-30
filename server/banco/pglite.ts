import { PGlite } from '@electric-sql/pglite'
import type { Banco, Consulta } from './tipos.js'

/**
 * Postgres embutido, só para desenvolvimento e testes. Não é importado pela função publicada.
 * Sem pasta, os dados ficam em memória.
 */
export async function abrirPglite(pasta?: string): Promise<Banco> {
  const db = await PGlite.create(pasta ? { dataDir: pasta } : {})
  const usar = (alvo: Pick<PGlite, 'query'>): Consulta => ({
    async consultar<T extends object>(sql: string, parametros: unknown[] = []) {
      return (await alvo.query<T>(sql, parametros)).rows
    },
  })
  return {
    ...usar(db),
    transacao: (fazer) => db.transaction((tx) => fazer(usar(tx))),
    executarScript: async (sql) => {
      await db.transaction((tx) => tx.exec(sql))
    },
    encerrar: () => db.close(),
  }
}
