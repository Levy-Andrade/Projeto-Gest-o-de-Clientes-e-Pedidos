import type { Banco } from '../banco/tipos.js'
import { abrirPostgres } from '../banco/postgres.js'

/** Abre o banco de DATABASE_URL, roda a tarefa e fecha. Erro vira mensagem curta e código 1. */
export async function comBanco(tarefa: (banco: Banco) => Promise<void>): Promise<void> {
  try {
    process.loadEnvFile()
  } catch {
    // Sem arquivo .env: vale o que já estiver no ambiente.
  }
  const url = process.env.DATABASE_URL?.trim()
  if (!url) {
    console.error('Defina DATABASE_URL com o endereço do Postgres (veja .env.example).')
    process.exitCode = 1
    return
  }
  const banco = abrirPostgres(url, { conexoes: 1 })
  try {
    await tarefa(banco)
  } catch (erro) {
    console.error('Não deu certo:', erro instanceof Error ? erro.message : erro)
    process.exitCode = 1
  } finally {
    await banco.encerrar()
  }
}
