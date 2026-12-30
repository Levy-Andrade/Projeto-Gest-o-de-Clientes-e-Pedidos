import { diaBrasilia } from '../../compartilhado/resumo.js'

export { formatarMoeda, formatarTelefone, formatarCep } from '../../compartilhado/regras.js'

const FUSO = 'America/Sao_Paulo'
const curta = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: FUSO })
const hora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO })
const diaMes = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const longa = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const inteiro = new Intl.NumberFormat('pt-BR')
const curtaMoeda = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

export const formatarData = (iso: string) => curta.format(new Date(iso))
export const formatarHora = (iso: string) => hora.format(new Date(iso))
export const formatarDataHora = (iso: string) => `${formatarData(iso)} às ${formatarHora(iso)}`
/** Recebe AAAA-MM-DD e devolve "28 de dez.". */
export const formatarDia = (dia: string) => diaMes.format(new Date(`${dia}T00:00:00Z`))
export const formatarDiaLongo = (dia: string) => longa.format(new Date(`${dia}T00:00:00Z`))
export const formatarNumero = (n: number) => inteiro.format(n)
export const formatarCompacto = (n: number) => curtaMoeda.format(n)

/** "Hoje, 14:20", "Ontem, 09:10" ou a data. */
export function formatarRecente(iso: string, agora = new Date()): string {
  const dia = diaBrasilia(iso)
  if (dia === diaBrasilia(agora)) return `Hoje, ${formatarHora(iso)}`
  if (dia === diaBrasilia(new Date(agora.getTime() - 86_400_000))) return `Ontem, ${formatarHora(iso)}`
  return formatarData(iso)
}

export function plural(n: number, um: string, varios: string): string {
  return `${formatarNumero(n)} ${n === 1 ? um : varios}`
}

/** Sem acento e em minúsculas, para a busca encontrar "ecobag" e "Órbita" de qualquer jeito. */
export function simplificar(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

/** Aceita "89,90", "1.089,90" e "89.90". Devolve null quando não é um valor. */
export function lerValor(texto: string): number | null {
  const limpo = texto.replace(/[R$\s\u00a0]/g, '')
  if (limpo === '') return null
  const normal = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : /^\d{1,3}(\.\d{3})+$/.test(limpo) ? limpo.replace(/\./g, '') : limpo
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return null
  return Number(normal)
}

export const valorParaCampo = (n: number) => n.toFixed(2).replace('.', ',')
