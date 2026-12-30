import catalogoJson from '../compartilhado/catalogo.json' with { type: 'json' }
import type { Produto } from '../compartilhado/tipos.js'

export const catalogo = catalogoJson as Produto[]
