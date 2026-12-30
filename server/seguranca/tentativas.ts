import { createHash } from 'node:crypto'
import type { Consulta } from '../banco/tipos.js'
import { ErroApi } from '../erros.js'

const JANELA_MINUTOS = 15

function chave(partes: string[]): string {
  return createHash('sha256').update(partes.join('\n')).digest('hex')
}

/** Conta antes de conferir a senha, para que tentativas simultâneas também sejam contadas. */
async function contar(banco: Consulta, partes: string[], limite: number): Promise<void> {
  const [linha] = await banco.consultar<{ quantidade: number }>(
    `INSERT INTO tentativas AS t (chave, inicio, quantidade) VALUES ($1, now(), 1)
     ON CONFLICT (chave) DO UPDATE SET
       quantidade = CASE WHEN t.inicio < now() - make_interval(mins => $2) THEN 1 ELSE t.quantidade + 1 END,
       inicio     = CASE WHEN t.inicio < now() - make_interval(mins => $2) THEN now() ELSE t.inicio END
     RETURNING quantidade`,
    [chave(partes), JANELA_MINUTOS],
  )
  if (linha && linha.quantidade > limite) {
    throw new ErroApi(429, 'Muitas tentativas seguidas. Espere 15 minutos e tente de novo.')
  }
}

export const tentativas = {
  /**
   * Dois limites: um por endereço de rede, outro por e-mail naquele endereço.
   * O e-mail sozinho não trava, senão qualquer um bloquearia a conta de outra pessoa.
   */
  async entrada(banco: Consulta, area: string, ip: string, email: string): Promise<void> {
    await contar(banco, ['entrar', area, ip], 40)
    await contar(banco, ['entrar', area, ip, email], 8)
  },
  async cadastro(banco: Consulta, area: string, ip: string): Promise<void> {
    await contar(banco, ['cadastro', area, ip], 10)
    await banco.consultar(`DELETE FROM tentativas WHERE inicio < now() - interval '1 day'`)
  },
  async zerar(banco: Consulta, area: string, ip: string, email: string): Promise<void> {
    await banco.consultar('DELETE FROM tentativas WHERE chave = $1', [chave(['entrar', area, ip, email])])
  },
}
