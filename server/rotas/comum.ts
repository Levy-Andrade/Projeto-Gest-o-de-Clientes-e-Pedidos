import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { UsuarioLogado } from '../repositorios/contas.js'
import type { Cliente } from '../../compartilhado/tipos.js'
import { ErroApi, naoEncontrado } from '../erros.js'
import { lerId } from '../validacao.js'

export interface Ambiente {
  Variables: { ip: string; usuario: UsuarioLogado; cliente: Cliente }
}
export type C = Context<Ambiente>

export function ok(c: C, dados: unknown, status: ContentfulStatusCode = 200): Response {
  return c.json({ sucesso: true, dados }, status)
}

export async function corpo(c: C): Promise<unknown> {
  if (!/^application\/json\b/i.test(c.req.header('content-type') ?? '')) {
    throw new ErroApi(400, 'Envie os dados em JSON (Content-Type: application/json).')
  }
  try {
    return await c.req.json()
  } catch (erro) {
    if (erro instanceof SyntaxError) throw new ErroApi(400, 'O JSON enviado está incompleto ou inválido.')
    throw erro
  }
}

export function idDaRota(c: C, oque: string): number {
  const id = lerId(c.req.param('id') ?? '')
  if (id === null) throw naoEncontrado(oque)
  return id
}
