import { mkdir } from 'node:fs/promises'
import { serve } from '@hono/node-server'
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context } from 'hono'
import { criarApp } from './app.js'
import { abrirPostgres } from './banco/postgres.js'
import { lerConfig } from './config.js'

// Servidor para desenvolvimento e para o contêiner. Na Vercel, a entrada é `api/index.ts`.
try {
  process.loadEnvFile()
} catch {
  // Sem arquivo .env: vale o que já estiver no ambiente.
}

const config = lerConfig(process.env)
const banco = config.bancoUrl ? abrirPostgres(config.bancoUrl, { conexoes: 10 }) : await bancoDeDesenvolvimento()

/** Sem DATABASE_URL, um Postgres embutido já com os dados de exemplo. Nunca em produção. */
async function bancoDeDesenvolvimento() {
  const { abrirPglite } = await import('./banco/pglite.js')
  const { migrar } = await import('./banco/migrar.js')
  const { semearExemplos } = await import('./exemplos.js')
  const { catalogo } = await import('./catalogo.js')
  const pasta = process.env.PGLITE_PASTA?.trim()
  if (pasta) await mkdir(pasta, { recursive: true })
  const embutido = await abrirPglite(pasta)
  await migrar(embutido)
  await semearExemplos(embutido, catalogo, new Date())
  console.log(`Banco embutido ${pasta ? `em ${pasta}` : 'em memória: os dados somem ao encerrar'}.`)
  return embutido
}

const app = criarApp({
  banco,
  config,
  ipDaConexao: (env) => getConnInfo({ env } as Context).remote.address,
})
const porta = Number(process.env.PORTA) || 5103
const servidor = serve({ fetch: app.fetch, port: porta }, () => console.log(`API em http://localhost:${porta}/api/saude`))

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sinal, () => {
    servidor.close(() => void banco.encerrar().then(() => process.exit(0)))
    // Conexão presa não pode segurar o encerramento para sempre.
    setTimeout(() => process.exit(0), 5_000).unref()
  })
}
