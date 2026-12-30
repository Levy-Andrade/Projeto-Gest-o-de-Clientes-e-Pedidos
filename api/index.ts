import { criarApp } from '../server/app.js'
import { abrirPostgres } from '../server/banco/postgres.js'
import { lerConfig } from '../server/config.js'
import { ErroConfiguracao } from '../server/erros.js'

// Função única da Vercel: o vercel.json manda todo /api/* para cá.
type Atender = (requisicao: Request) => Response | Promise<Response>

function montar(): Atender {
  try {
    const config = lerConfig({ ...process.env, NODE_ENV: 'production' })
    const app = criarApp({ config, banco: abrirPostgres(config.bancoUrl as string) })
    return (requisicao) => app.fetch(requisicao)
  } catch (erro) {
    if (!(erro instanceof ErroConfiguracao)) throw erro
    // O site em modo demonstração não usa a API, então a falta de configuração não derruba nada.
    console.error(erro.message)
    return () =>
      Response.json(
        { sucesso: false, mensagem: 'A API ainda não foi configurada neste endereço.', erros: [] },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      )
  }
}

export default { fetch: montar() }
