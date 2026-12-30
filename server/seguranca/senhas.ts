import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

// Cerca de 32 MB de memória por conta: caro para quem tenta adivinhar em massa.
const PADRAO = { N: 2 ** 15, r: 8, p: 3 }
const TAMANHO = 32

function derivar(senha: string, sal: Buffer, custo: typeof PADRAO): Promise<Buffer> {
  return new Promise((resolver, falhar) => {
    // NFKC: a mesma senha digitada em teclados diferentes gera os mesmos bytes.
    scrypt(senha.normalize('NFKC'), sal, TAMANHO, { ...custo, maxmem: 128 * 1024 * 1024 }, (erro, chave) =>
      erro ? falhar(erro) : resolver(chave),
    )
  })
}

/** Guarda os parâmetros junto do resultado, para poder aumentar o custo no futuro. */
export async function gerarHash(senha: string): Promise<string> {
  const sal = randomBytes(16)
  const chave = await derivar(senha, sal, PADRAO)
  return ['scrypt', PADRAO.N, PADRAO.r, PADRAO.p, sal.toString('base64'), chave.toString('base64')].join('$')
}

let hashFalso: Promise<string> | undefined

/**
 * Compara em tempo constante. Quando a conta não existe, `hash` é null e a conta pesada é
 * feita do mesmo jeito, para o tempo de resposta não revelar quais e-mails têm cadastro.
 */
export async function conferirSenha(senha: string, hash: string | null): Promise<boolean> {
  hashFalso ??= gerarHash(randomBytes(16).toString('hex'))
  const [tipo, n, r, p, sal, esperado] = (hash ?? (await hashFalso)).split('$')
  if (tipo !== 'scrypt' || !sal || !esperado) return false
  const alvo = Buffer.from(esperado, 'base64')
  const chave = await derivar(senha, Buffer.from(sal, 'base64'), { N: Number(n), r: Number(r), p: Number(p) })
  const confere = alvo.length === chave.length && timingSafeEqual(alvo, chave)
  return confere && hash !== null
}
