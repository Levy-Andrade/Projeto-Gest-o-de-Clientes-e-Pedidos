import { ErroServico } from './contrato'

const RODADAS = 210_000
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, '0')).join('')

export const criarSal = () => hex(crypto.getRandomValues(new Uint8Array(16)))

/** A senha nunca é guardada: só o resultado desta derivação (PBKDF2, SHA-256), que não volta ao texto original. */
export async function derivarSenha(senha: string, sal: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new ErroServico(400, 'Este endereço não é seguro (https), e por isso o navegador não protege senhas. Use a demonstração da loja Núcleo.')
  }
  const texto = new TextEncoder()
  const chave = await crypto.subtle.importKey('raw', texto.encode(senha), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: texto.encode(sal), iterations: RODADAS }, chave, 256))
}
