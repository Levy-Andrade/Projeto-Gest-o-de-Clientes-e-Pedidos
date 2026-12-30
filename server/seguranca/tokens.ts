import { SignJWT, jwtVerify } from 'jose'
import { ErroApi } from '../erros.js'

const EMISSOR = 'nucleo-api'
const VALIDADE = { painel: '8h', loja: '7d' } as const

/** Um token da loja não entra no painel, nem o contrário. */
export type Publico = keyof typeof VALIDADE

export function criarTokens(segredo: Uint8Array) {
  return {
    emitir(publico: Publico, id: number): Promise<string> {
      return new SignJWT()
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer(EMISSOR)
        .setAudience(publico)
        .setSubject(String(id))
        .setIssuedAt()
        .setExpirationTime(VALIDADE[publico])
        .sign(segredo)
    },

    /** Id de quem entrou. Falha com 401 se o token faltar, vencer ou não for deste público. */
    async conferir(publico: Publico, cabecalho: string | undefined): Promise<number> {
      const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(cabecalho ?? '')?.[1]
      if (!token) throw new ErroApi(401, 'Entre na sua conta para continuar.')
      try {
        const { payload } = await jwtVerify(token, segredo, {
          algorithms: ['HS256'],
          issuer: EMISSOR,
          audience: publico,
          requiredClaims: ['exp', 'sub'],
        })
        const id = Number(payload.sub)
        if (Number.isSafeInteger(id) && id > 0) return id
      } catch {
        // Vencido, adulterado ou de outro público: para quem chama é a mesma coisa.
      }
      throw new ErroApi(401, 'Sua sessão terminou. Entre de novo.')
    },
  }
}

export type Tokens = ReturnType<typeof criarTokens>
