import { describe, expect, it } from 'vitest'
import catalogoJson from '../../compartilhado/catalogo.json' with { type: 'json' }
import { gerarExemplos } from '../../compartilhado/exemplos.js'
import {
  TODOS_STATUS,
  calcularTotais,
  cepValido,
  codificarPedido,
  codigoPedidoValido,
  contaNoFaturamento,
  cupomValido,
  decodificarPedido,
  emailValido,
  faltaParaFreteGratis,
  formatarCep,
  formatarTelefone,
  gerarCodigoPedido,
  gerarSlug,
  paraCentavos,
  podeMudarStatus,
  senhaValida,
  telefoneValido,
  ufValida,
} from '../../compartilhado/regras.js'
import { calcularResumo, diaBrasilia } from '../../compartilhado/resumo.js'
import type { PedidoCompartilhado, Produto, StatusPedido } from '../../compartilhado/tipos.js'

const catalogo = catalogoJson as Produto[]
const hoje = new Date('2026-07-07T18:30:00Z')

describe('valores', () => {
  it('soma sem erro de ponto flutuante', () => {
    expect(paraCentavos(1.005)).toBe(101)
    expect(paraCentavos(89.9)).toBe(8990)
    expect(calcularTotais({ itens: [{ preco: 89.9, quantidade: 3 }], pagamento: 'cartao' })).toEqual({
      subtotal: 269.7, desconto: 0, descontoPix: 0, frete: 24.9, total: 294.6,
    })
  })

  it('cobra frete até 298,99 e libera a partir de 299,00', () => {
    const frete = (preco: number) => calcularTotais({ itens: [{ preco, quantidade: 1 }], pagamento: 'boleto' }).frete
    expect(frete(298.99)).toBe(24.9)
    expect(frete(299)).toBe(0)
  })

  it('usa o valor com cupom, e não o do Pix, para o frete grátis', () => {
    const comCupom = calcularTotais({ itens: [{ preco: 299, quantidade: 1 }], cupom: ' primeira10 ', pagamento: 'cartao' })
    expect(comCupom).toEqual({ subtotal: 299, desconto: 29.9, descontoPix: 0, frete: 24.9, total: 294 })
    const noPix = calcularTotais({ itens: [{ preco: 299, quantidade: 1 }], pagamento: 'pix' })
    expect(noPix).toEqual({ subtotal: 299, desconto: 0, descontoPix: 14.95, frete: 0, total: 284.05 })
  })

  it('aplica o Pix depois do cupom', () => {
    expect(calcularTotais({ itens: [{ preco: 109.9, quantidade: 1 }], cupom: 'PRIMEIRA10', pagamento: 'pix' })).toEqual({
      subtotal: 109.9, desconto: 10.99, descontoPix: 4.95, frete: 24.9, total: 118.86,
    })
  })

  it('não cobra frete de carrinho vazio e ignora cupom desconhecido', () => {
    expect(calcularTotais({ itens: [], cupom: 'X', pagamento: 'pix' }).total).toBe(0)
    expect(cupomValido('toString')).toBe(false)
    expect(faltaParaFreteGratis(200, 20)).toBe(119)
    expect(faltaParaFreteGratis(400, 0)).toBe(0)
  })
})

describe('status', () => {
  it('permite só um passo por vez e cancelamento até a separação', () => {
    const permitidas: string[] = []
    for (const de of TODOS_STATUS) for (const para of TODOS_STATUS) if (podeMudarStatus(de, para)) permitidas.push(`${de}>${para}`)
    expect(permitidas.sort()).toEqual(
      ['Pendente>Pago', 'Pago>Separacao', 'Separacao>Enviado', 'Enviado>Entregue',
        'Pendente>Cancelado', 'Pago>Cancelado', 'Separacao>Cancelado'].sort(),
    )
  })
})

describe('validações', () => {
  it('confere e-mail, telefone, CEP, UF e senha', () => {
    for (const bom of ['a@b.co', 'cliente@exemplo.com', 'nome.sobrenome+x@loja.com.br']) expect(emailValido(bom)).toBe(true)
    for (const ruim of ['', 'a@b', 'a b@c.com', 'a@@b.com', 'a@b..com', '<x>@b.com']) expect(emailValido(ruim)).toBe(false)
    expect(telefoneValido('(11) 90000-0001')).toBe(true)
    expect(telefoneValido('1133334444')).toBe(true)
    for (const ruim of ['11 80000-0001', '01 90000-0001', '900000001', '']) expect(telefoneValido(ruim)).toBe(false)
    expect(cepValido('01310-100')).toBe(true)
    expect(cepValido('00000-000')).toBe(false)
    expect(ufValida('SP')).toBe(true)
    expect(ufValida('XX')).toBe(false)
    expect(senhaValida('nucleo123')).toBe(true)
    expect(senhaValida('12345678')).toBe(false)
    expect(formatarTelefone('11900000001')).toBe('(11) 90000-0001')
    expect(formatarCep('01310100')).toBe('01310-100')
    expect(gerarSlug('  Órbita & Ação! ')).toBe('orbita-acao')
  })

  it('gera códigos sem letras ambíguas', () => {
    for (let i = 0; i < 500; i++) expect(codigoPedidoValido(gerarCodigoPedido())).toBe(true)
    for (const ruim of ['NC-ABC1DE', 'NC-ABCODE', 'nc-ABCDEF', 'NC-ABCDEFG']) expect(codigoPedidoValido(ruim)).toBe(false)
  })
})

describe('pedido compartilhado entre os sites', () => {
  const pedido: PedidoCompartilhado = {
    codigo: 'NC-ABCDEF', criadoEm: '2026-07-07T12:00:00.000Z', cliente: { nome: 'João Conceição', cidade: 'São Paulo', uf: 'SP' },
    itens: [{ sku: 'NC01-PRE-M', quantidade: 2 }], cupom: 'PRIMEIRA10', pagamento: 'pix', pago: true,
  }
  it('vai e volta com acentos', () => {
    const texto = codificarPedido(pedido)
    expect(texto).toMatch(/^[\w-]+$/)
    expect(decodificarPedido(texto)).toEqual(pedido)
  })
  it('recusa conteúdo adulterado e descarta campos extras', () => {
    const tentar = (mudanca: object) => decodificarPedido(codificarPedido({ ...pedido, ...mudanca }))
    expect(tentar({ codigo: 'NC-000000' })).toBeNull()
    expect(tentar({ itens: [{ sku: 'NC01-PRE-M', quantidade: -1 }] })).toBeNull()
    expect(tentar({ itens: [] })).toBeNull()
    expect(tentar({ pagamento: 'fiado' })).toBeNull()
    expect(tentar({ cliente: { nome: 'x', cidade: 'y', uf: 'ZZ' } })).toBeNull()
    expect(tentar({ total: 0.01 })).toEqual(pedido)
    expect(decodificarPedido('###')).toBeNull()
    expect(decodificarPedido('YWJj')).toBeNull()
  })
})

describe('dados de exemplo', () => {
  const { clientes, pedidos } = gerarExemplos({ catalogo, hoje })

  it('repete o mesmo resultado para a mesma data', () => {
    expect(gerarExemplos({ catalogo, hoje })).toEqual({ clientes, pedidos })
  })

  it.each(['2026-07-07T18:30:00Z', '2026-01-01T03:05:00Z', '2027-02-28T02:59:00Z', '2026-12-28T12:00:00Z'])(
    'é coerente em %s',
    (iso) => {
      const agora = new Date(iso)
      const e = gerarExemplos({ catalogo, hoje: agora })
      expect(e.clientes).toHaveLength(14)
      expect(e.pedidos).toHaveLength(60)
      expect(new Set(e.pedidos.map((p) => p.codigo)).size).toBe(60)
      expect(new Set(e.pedidos.map((p) => p.status))).toEqual(new Set<StatusPedido>(TODOS_STATUS))
      expect(e.clientes.every((c) => c.email.endsWith('@exemplo.com') && telefoneValido(c.telefone) && c.totalPedidos > 0)).toBe(true)
      for (const p of e.pedidos) {
        const c = calcularTotais({
          itens: p.itens.map((i) => ({ preco: i.precoUnitario, quantidade: i.quantidade })), cupom: p.cupom, pagamento: p.pagamento.forma,
        })
        expect(p).toMatchObject(c)
        expect(p.itens.length).toBeGreaterThan(0)
        const tempos = p.historico.map((h) => Date.parse(h.em))
        expect([...tempos].sort((a, b) => a - b)).toEqual(tempos)
        expect(tempos.at(-1)).toBeLessThanOrEqual(agora.getTime())
        expect(agora.getTime() - Date.parse(p.criadoEm)).toBeLessThan(91 * 86_400_000)
        expect(p.historico.at(-1)?.status).toBe(p.status)
        expect(Date.parse(e.clientes[p.clienteId - 1]!.criadoEm)).toBeLessThan(Date.parse(p.criadoEm))
      }
      const faturado = (de: number, ate: number) => e.pedidos.filter((p) => {
        const d = (agora.getTime() - Date.parse(p.criadoEm)) / 86_400_000
        return d >= de && d < ate
      }).length
      expect(faturado(0, 30)).toBeGreaterThan(faturado(60, 91))
    },
  )

  it('fecha as contas do resumo', () => {
    const r = calcularResumo({ pedidos, clientes, produtos: catalogo, dias: 30, hoje })
    expect(r.vendasPorDia).toHaveLength(30)
    expect(r.vendasPorDia.at(-1)?.dia).toBe(diaBrasilia(hoje))
    const soma = r.vendasPorDia.reduce((s, d) => s + paraCentavos(d.total), 0)
    expect(soma).toBe(paraCentavos(r.faturamento))
    expect(r.porStatus.reduce((s, x) => s + x.quantidade, 0)).toBe(r.pedidos)
    const cobrado = r.porStatus.filter((x) => contaNoFaturamento(x.status)).reduce((s, x) => s + paraCentavos(x.total), 0)
    expect(cobrado).toBe(paraCentavos(r.faturamento))
    expect(r.estoqueBaixo.filter((v) => v.estoque === 0).map((v) => v.sku)).toEqual(['NC02-PRE-GG', 'NC05-ARE-P'])
  })
})
