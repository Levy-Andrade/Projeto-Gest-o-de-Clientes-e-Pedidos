import { beforeEach, describe, expect, it, vi } from 'vitest'
import { codificarPedido } from '../../compartilhado/regras.js'
import { criarServicosApi } from '../../src/servicos/api'
import { SESSAO_VENCIDA } from '../../src/servicos'

const resposta = (status: number, corpo: unknown) => new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status })
const api = criarServicosApi('https://api.exemplo.com/api/')

describe('modo API', () => {
  beforeEach(() => localStorage.setItem('gestao:sessao-api', 'token-de-teste'))

  it('monta o endereço com os filtros e manda a sessão', async () => {
    const buscar = vi.spyOn(globalThis, 'fetch').mockResolvedValue(resposta(200, { sucesso: true, dados: { itens: [] } }))
    await api.pedidos.listar({ status: ['Pago', 'Enviado'], ordem: '-total', busca: '', pagina: 2 })
    const [url, opcoes] = buscar.mock.calls[0] ?? []
    expect(url).toBe('https://api.exemplo.com/api/pedidos?status=Pago%2CEnviado&ordem=-total&pagina=2')
    expect(opcoes?.headers).toMatchObject({ Authorization: 'Bearer token-de-teste' })
  })

  it('falha de rede vira erro claro e nunca cai para a demonstração', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(api.clientes.listar()).rejects.toMatchObject({ status: 0, message: expect.stringContaining('Não foi possível falar com o servidor') })
    expect(localStorage.getItem('gestao:dados')).toBeNull()
  })

  it('repassa mensagem e campos do servidor', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(resposta(409, { sucesso: false, mensagem: 'Já existe.', erros: [{ campo: 'email', mensagem: 'Já existe.' }] }))
    await expect(api.clientes.criar({ nome: 'A', email: 'a@exemplo.com', telefone: '' })).rejects.toMatchObject({ status: 409, message: 'Já existe.', erros: [{ campo: 'email' }] })
  })

  it('resposta que não é JSON vira erro legível', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(resposta(502, '<html>Bad gateway</html>'))
    await expect(api.resumo(30)).rejects.toMatchObject({ status: 502, message: expect.stringContaining('inesperado') })
  })

  it('sessão vencida limpa o acesso e avisa o painel', async () => {
    const venceu = vi.fn()
    window.addEventListener(SESSAO_VENCIDA, venceu, { once: true })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(resposta(401, { sucesso: false, mensagem: 'Entre de novo.', erros: [] }))
    await expect(api.eu()).rejects.toMatchObject({ status: 401 })
    expect(venceu).toHaveBeenCalledOnce()
    expect(api.temSessao()).toBe(false)
  })

  it('link da loja só localiza o pedido, sem criar nada', async () => {
    const buscar = vi.spyOn(globalThis, 'fetch').mockResolvedValue(resposta(200, { sucesso: true, dados: { itens: [{ id: 9, codigo: 'NC-7K4PXM' }] } }))
    const fragmento = codificarPedido({ codigo: 'NC-7K4PXM', criadoEm: new Date().toISOString(), cliente: { nome: 'Joana', cidade: 'Natal', uf: 'RN' }, itens: [{ sku: 'NC01-PRE-M', quantidade: 1 }], cupom: null, pagamento: 'pix', pago: true })
    expect(await api.receberPedidoDaLoja(fragmento)).toMatchObject({ novo: false, pedido: { id: 9 } })
    expect(buscar.mock.calls.every(([, o]) => o?.method === 'GET')).toBe(true)
  })
})
