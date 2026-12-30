import { attachDatabasePool } from '@vercel/functions'
import pg from 'pg'
import type { Banco, Consulta } from './tipos.js'
import { podeTentarDeNovo } from './tipos.js'

/** Postgres de verdade. O conjunto de conexões é pequeno porque cada função na nuvem abre o seu. */
export function abrirPostgres(url: string, opcoes: { conexoes?: number; esquema?: string } = {}): Banco {
  const pool = new pg.Pool({
    connectionString: url,
    max: opcoes.conexoes ?? 3,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 8_000,
    statement_timeout: 15_000,
    ...(opcoes.esquema ? { options: `-c search_path=${opcoes.esquema}` } : {}),
  })
  // Sem este ouvinte, uma conexão ociosa derrubada pelo banco encerraria o processo.
  pool.on('error', (erro) => console.error('[banco] conexão ociosa caiu:', erro.message))
  // Fora da Vercel esta chamada não faz nada.
  attachDatabasePool(pool)

  const usar = (cliente: pg.Pool | pg.PoolClient): Consulta => ({
    async consultar<T extends object>(sql: string, parametros: unknown[] = []) {
      return (await cliente.query(sql, parametros)).rows as T[]
    },
  })

  async function emTransacao<T>(fazer: (cliente: pg.PoolClient) => Promise<T>): Promise<T> {
    const cliente = await pool.connect()
    let quebrada: Error | undefined
    try {
      await cliente.query('BEGIN')
      const resultado = await fazer(cliente)
      await cliente.query('COMMIT')
      return resultado
    } catch (erro) {
      await cliente.query('ROLLBACK').catch((falha: Error) => {
        quebrada = falha
      })
      throw erro
    } finally {
      cliente.release(quebrada)
    }
  }

  return {
    ...usar(pool),
    async transacao(fazer) {
      for (let tentativa = 1; ; tentativa++) {
        try {
          return await emTransacao((cliente) => fazer(usar(cliente)))
        } catch (erro) {
          if (tentativa >= 3 || !podeTentarDeNovo(erro)) throw erro
        }
      }
    },
    async executarScript(sql) {
      await emTransacao((cliente) => cliente.query(sql))
    },
    encerrar: () => pool.end(),
  }
}
