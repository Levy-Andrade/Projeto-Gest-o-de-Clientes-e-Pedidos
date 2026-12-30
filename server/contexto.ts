import type { Banco } from './banco/tipos.js'
import type { ProvedorPagamento } from './pagamentos/provedor.js'
import type { Tokens } from './seguranca/tokens.js'

/** Tudo de que os serviços precisam. Montado uma vez em `app.ts` e trocável nos testes. */
export interface Contexto {
  banco: Banco
  tokens: Tokens
  provedor: ProvedorPagamento
  agora: () => Date
}

/** A loja pública é sempre a Núcleo, reservada na primeira migração. */
export const EMPRESA_LOJA = 1
