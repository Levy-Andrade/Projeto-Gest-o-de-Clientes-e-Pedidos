import { randomBytes } from 'node:crypto'
import { ErroConfiguracao } from './erros.js'

export interface ConfigMercadoPago {
  token: string
  segredoAviso: string
  urlLoja: string
  urlApi: string
}

export interface Config {
  producao: boolean
  bancoUrl: string | null
  jwtSegredo: Uint8Array
  origensPermitidas: string[]
  /** Só confie em X-Real-IP quando há um proxy seu (Vercel, nginx) que sempre o preenche. */
  confiarProxy: boolean
  mercadoPago: ConfigMercadoPago | null
}

type Ambiente = Readonly<Record<string, string | undefined>>

/** Lê e confere as variáveis de ambiente. Em produção, falha em vez de usar valor inseguro. */
export function lerConfig(env: Ambiente): Config {
  const ler = (nome: string) => env[nome]?.trim() || null
  const producao = env.NODE_ENV === 'production' || ler('VERCEL') !== null
  const problemas: string[] = []

  const bancoUrl = ler('DATABASE_URL')
  if (producao && !bancoUrl) problemas.push('falta DATABASE_URL (endereço do Postgres)')

  const segredo = ler('JWT_SEGREDO')
  if (producao && !segredo) problemas.push('falta JWT_SEGREDO (gere um com: openssl rand -base64 48)')
  if (segredo && segredo.length < 32) problemas.push('JWT_SEGREDO precisa ter pelo menos 32 caracteres')

  const origens = (ler('ORIGENS_PERMITIDAS') ?? (producao ? '' : 'http://localhost:5101,http://localhost:5102'))
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  for (const origem of origens) {
    if (!URL.canParse(origem) || new URL(origem).origin !== origem) {
      problemas.push(`ORIGENS_PERMITIDAS tem um endereço inválido: ${origem} (use só o domínio, como https://loja.exemplo.com)`)
    }
  }

  const token = ler('MERCADOPAGO_ACCESS_TOKEN')
  let mercadoPago: ConfigMercadoPago | null = null
  if (token) {
    const segredoAviso = ler('MERCADOPAGO_WEBHOOK_SEGREDO')
    const urlLoja = ler('URL_LOJA')?.replace(/\/+$/, '') ?? null
    const urlApi = ler('URL_API')?.replace(/\/+$/, '') ?? null
    if (!segredoAviso) problemas.push('com MERCADOPAGO_ACCESS_TOKEN, falta MERCADOPAGO_WEBHOOK_SEGREDO')
    if (!urlLoja?.startsWith('https://')) problemas.push('com MERCADOPAGO_ACCESS_TOKEN, URL_LOJA precisa ser um endereço https')
    if (!urlApi?.startsWith('https://')) problemas.push('com MERCADOPAGO_ACCESS_TOKEN, URL_API precisa ser um endereço https')
    if (segredoAviso && urlLoja && urlApi) mercadoPago = { token, segredoAviso, urlLoja, urlApi }
  }

  if (problemas.length > 0) throw new ErroConfiguracao(`Configuração da API incompleta: ${problemas.join('; ')}.`)

  return {
    producao,
    bancoUrl,
    // Em desenvolvimento, um segredo novo a cada execução: ninguém copia um valor fixo para produção.
    jwtSegredo: segredo ? new TextEncoder().encode(segredo) : randomBytes(48),
    origensPermitidas: origens,
    confiarProxy: ler('VERCEL') !== null || ler('CONFIAR_PROXY') === '1',
    mercadoPago,
  }
}
