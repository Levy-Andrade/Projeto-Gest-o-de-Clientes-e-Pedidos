import { readFile, readdir } from 'node:fs/promises'
import type { Banco } from './tipos.js'

const PASTA = new URL('../migracoes/', import.meta.url)

/**
 * Aplica, em ordem, os arquivos que ainda não rodaram. Cada arquivo é uma transação que
 * também grava o próprio nome; se dois processos rodarem juntos, o segundo falha na chave
 * primária e desfaz tudo, sem deixar o banco pela metade.
 */
export async function migrar(banco: Banco): Promise<string[]> {
  await banco.executarScript(
    'CREATE TABLE IF NOT EXISTS migracoes (nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())',
  )
  const feitas = new Set((await banco.consultar<{ nome: string }>('SELECT nome FROM migracoes')).map((m) => m.nome))
  const arquivos = (await readdir(PASTA)).filter((nome) => /^\d{3}_[a-z_]+\.sql$/.test(nome)).sort()
  const novas = arquivos.filter((nome) => !feitas.has(nome))
  for (const nome of novas) {
    const sql = await readFile(new URL(nome, PASTA), 'utf8')
    await banco.executarScript(`INSERT INTO migracoes (nome) VALUES ('${nome}');\n${sql}`)
  }
  return novas
}
