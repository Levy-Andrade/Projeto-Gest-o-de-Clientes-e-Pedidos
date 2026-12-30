import type { ErroDeCampo } from '../compartilhado/tipos.js'

export type StatusErro = 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500 | 502 | 503

/** Erro esperado: a mensagem é escrita para a pessoa e pode aparecer na tela. */
export class ErroApi extends Error {
  readonly status: StatusErro
  readonly erros: ErroDeCampo[]

  constructor(status: StatusErro, mensagem: string, erros: ErroDeCampo[] = []) {
    super(mensagem)
    this.name = 'ErroApi'
    this.status = status
    this.erros = erros
  }
}

/** Problema de configuração do servidor (variável faltando ou inválida). */
export class ErroConfiguracao extends Error {
  override readonly name = 'ErroConfiguracao'
}

export const naoEncontrado = (oque: string) => new ErroApi(404, `${oque} não existe ou não está disponível.`)

export function erroNoCampo(status: 409 | 422, campo: string, mensagem: string): ErroApi {
  return new ErroApi(status, mensagem, [{ campo, mensagem }])
}

/** Nome da restrição UNIQUE violada, ou null se o erro for outro. */
export function restricaoUnicaViolada(erro: unknown): string | null {
  if (typeof erro !== 'object' || erro === null || !('code' in erro) || erro.code !== '23505') return null
  return 'constraint' in erro && typeof erro.constraint === 'string' ? erro.constraint : ''
}
