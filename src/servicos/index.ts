import { criarServicosApi } from './api'
import type { Servicos } from './contrato'
import { criarServicosDemonstracao } from './demonstracao'

const urlApi = (import.meta.env.VITE_API_URL ?? '').trim()

/** Um modo ou o outro, escolhido no build. Falha da API nunca cai para a demonstração. */
export const servicos: Servicos = urlApi ? criarServicosApi(urlApi) : criarServicosDemonstracao()
export const MODO_DEMO = servicos.modo === 'demonstracao'
export const URL_LOJA = (import.meta.env.VITE_LOJA_URL ?? 'https://ecommerce-lucas-gp47.vercel.app').trim().replace(/\/+$/, '')

export * from './contrato'
