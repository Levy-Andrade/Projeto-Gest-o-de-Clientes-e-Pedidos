import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CodigoBarras } from '../../src/pecas/CodigoBarras'
import { montarCsv } from '../../src/uteis/csv'
import { lerValor, plural } from '../../src/uteis/formato'
import { sugerirSku } from '../../src/uteis/sku'

describe('planilha', () => {
  it('abre certo no Excel em português', () => {
    expect(montarCsv(['Nome', 'Total'], [['Órbita; "nova"', 1234.5]])).toBe('\uFEFFNome;Total\r\n"Órbita; ""nova""";1234,50\r\n')
  })
  it('não deixa texto virar fórmula', () => {
    expect(montarCsv(['Nome'], [['=HYPERLINK("http://x")']])).toContain(`"'=HYPERLINK(""http://x"")"`)
  })
})

describe('valores digitados', () => {
  it.each([['89,90', 89.9], ['R$ 1.089,90', 1089.9], ['89.90', 89.9], ['1.200', 1200], ['', null], ['abc', null], ['-5', null], ['1,234', null]])('%s', (texto, valor) => {
    expect(lerValor(texto)).toBe(valor)
  })
  it('concorda em número', () => {
    expect(plural(1, 'item', 'itens')).toBe('1 item')
    expect(plural(0, 'item', 'itens')).toBe('0 itens')
  })
})

it('sugere SKU sem repetir', () => {
  expect(sugerirSku('Camiseta Órbita', 'Preto', 'GG', new Set())).toBe('CO-PRE-GG')
  expect(sugerirSku('Camiseta Órbita', 'Preto', 'GG', new Set(['CO-PRE-GG']))).toBe('CO-PRE-GG-2')
})

it('código de barras tem 5 barras por letra, com início e fim', () => {
  const { container } = render(<CodigoBarras texto="NC-7K4PXM" />)
  expect(container.querySelectorAll('rect')).toHaveLength((9 + 2) * 5)
})
