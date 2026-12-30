import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { codificarPedido } from '../../compartilhado/regras.js'
import { CHAVE_DADOS } from '../../src/servicos/banco'
import { CONTA_OPERADOR, servicos } from '../../src/servicos'
import { abrir, entrarNaNucleo, titulo } from './abrir'

const texto = (t: string) => (_: string, e: Element | null) => e?.textContent?.replace(/\u00a0/g, ' ') === t

describe('entrada', () => {
  it('abre a demonstração com um clique e mostra o painel cheio', async () => {
    const { usuario } = abrir('/')
    await usuario.click(await screen.findByRole('button', { name: 'Ver com a loja Núcleo' }))
    await titulo('Painel')
    expect(await screen.findByRole('heading', { name: 'O que fazer agora' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /esperando separação/ }).getAttribute('href')).toBe('/pedidos?status=Pago')
  })

  it('depois de entrar, volta para a tela que a pessoa queria abrir', async () => {
    const { usuario, roteador } = abrir('/clientes/2')
    await usuario.type(await screen.findByLabelText('E-mail'), 'demo@nucleo.com')
    await usuario.type(screen.getByLabelText('Senha'), 'nucleo123{Enter}')
    await titulo(/Rafael Nogueira/)
    expect(roteador.state.location.pathname).toBe('/clientes/2')
  })

  it('avisa quando recomeça por causa de dados estragados', async () => {
    localStorage.setItem(CHAVE_DADOS, '{{{')
    const { usuario } = abrir('/')
    await usuario.click(await screen.findByRole('button', { name: 'Ver com a loja Núcleo' }))
    expect(await screen.findByText(/estavam com problema/)).toBeTruthy()
  })
})

describe('criar empresa', () => {
  it('o ramo muda a prévia e os nomes do cadastro de produto', async () => {
    const { usuario, roteador } = abrir('/criar-empresa')
    await usuario.click(await screen.findByRole('button', { name: /Continuar/ }))
    expect(await screen.findByText('Escreva o nome da empresa.')).toBeTruthy()
    await usuario.type(screen.getByLabelText('Nome da empresa'), 'Doce Lar')
    await usuario.click(screen.getByRole('radio', { name: /Alimentação/ }))
    const previa = within(screen.getByLabelText('Prévia do seu painel'))
    expect(previa.getByText('Sabor')).toBeTruthy()
    expect(previa.getByText('Família')).toBeTruthy()
    expect(previa.queryByText('GG')).toBeNull()
    await usuario.click(screen.getByRole('button', { name: /Continuar/ }))
    await usuario.click(await screen.findByRole('checkbox', { name: /WhatsApp/ }))
    await usuario.click(screen.getByRole('button', { name: /Continuar/ }))
    await usuario.type(await screen.findByLabelText('Seu nome'), 'Ana Exemplo')
    await usuario.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com')
    await usuario.type(screen.getByLabelText('Senha'), 'bolo1234')
    await usuario.click(screen.getByRole('button', { name: 'Criar empresa' }))
    await titulo('Doce Lar está pronta para começar')
    expect(screen.queryByRole('button', { name: /dados de exemplo/ })).toBeNull()

    await usuario.click(screen.getByRole('link', { name: 'Cadastrar produto' }))
    await titulo('Novo produto')
    await usuario.type(screen.getByLabelText('Nome'), 'Bolo gelado')
    await usuario.type(screen.getByLabelText('Categoria'), 'Bolos')
    await usuario.type(screen.getByLabelText('Preço'), '42,50')
    await usuario.type(screen.getByLabelText('Novo sabor'), 'Limão, Coco{Enter}')
    await usuario.type(screen.getByLabelText('Nova porção'), 'Média{Enter}')
    expect(screen.getByRole('heading', { name: '2 combinações' })).toBeTruthy()
    const estoque = screen.getByLabelText('Estoque inicial de Limão, Média')
    await usuario.clear(estoque)
    await usuario.type(estoque, '7')
    await usuario.click(screen.getByRole('button', { name: 'Cadastrar produto' }))
    await titulo(/Bolo gelado/)
    expect(roteador.state.location.pathname).toBe('/produtos/1')
    expect(screen.getByRole('heading', { name: 'Estoque por sabor e porção' })).toBeTruthy()
    expect((screen.getByLabelText('Estoque de Bolo gelado, Limão, Média') as HTMLInputElement).value).toBe('7')
  })
})

describe('pedidos', () => {
  it('avança pelo botão do quadro, sem arrastar', async () => {
    await entrarNaNucleo()
    const { usuario } = abrir('/pedidos')
    const coluna = await screen.findByRole('region', { name: /^Pago:/ })
    const botao = within(coluna).getAllByRole('button', { name: /^Separar/ })[0]
    if (!botao) throw new Error('coluna Pago vazia')
    const codigo = botao.getAttribute('aria-label')?.replace('Separar ', '') ?? ''
    await usuario.click(botao)
    await waitFor(() => expect(within(screen.getByRole('region', { name: /^Em separação:/ })).getByText(codigo)).toBeTruthy())
  })

  it('cancela com confirmação que explica a devolução ao estoque', async () => {
    await entrarNaNucleo()
    const p = await servicos.pedidos.criar({ clienteId: 1, itens: [{ sku: 'NC01-PRE-M', quantidade: 2 }], pagamento: 'pix' })
    const { usuario } = abrir(`/pedidos/${p.id}`)
    await usuario.click(await screen.findByRole('button', { name: 'Cancelar pedido' }))
    const caixa = await screen.findByRole('dialog')
    expect(within(caixa).getByText('2 itens voltam para o estoque.')).toBeTruthy()
    await usuario.click(within(caixa).getByRole('button', { name: 'Cancelar pedido' }))
    await waitFor(async () => expect((await servicos.pedidos.abrir(p.id)).status).toBe('Cancelado'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).toBeNull())
  })

  it('novo pedido mostra o total ao vivo e limita ao estoque', async () => {
    await entrarNaNucleo()
    const { usuario, roteador } = abrir('/pedidos/novo?cliente=1')
    await usuario.click(await screen.findByRole('button', { name: /Camiseta Essencial/ }))
    await usuario.click(screen.getByRole('radio', { name: 'Roxo' }))
    await usuario.click(screen.getByRole('radio', { name: /^GG/ }))
    const mais = screen.getByRole('button', { name: 'Mais um' })
    await usuario.click(mais)
    expect((mais as HTMLButtonElement).disabled).toBe(true) // só há 2
    await usuario.click(screen.getByRole('button', { name: 'Adicionar ao pedido' }))
    await usuario.type(screen.getByLabelText(/Cupom/), 'primeira10{Enter}')
    // 179,80 - 17,98 - 8,09 + 24,90
    const resumo = screen.getByRole('complementary', { name: 'Resumo do pedido' })
    expect(within(resumo).getByText(texto('R$ 178,63'))).toBeTruthy()
    await usuario.click(within(resumo).getByRole('button', { name: 'Criar pedido' }))
    await waitFor(() => expect(roteador.state.location.pathname).toMatch(/^\/pedidos\/\d+$/))
    expect((await servicos.pedidos.abrir(61)).total).toBe(178.63)
  })

  it('filtros vêm do endereço', async () => {
    await entrarNaNucleo()
    abrir('/pedidos?status=Cancelado&origem=loja')
    const tabela = await screen.findByRole('table', { name: 'Pedidos' })
    const linhas = within(tabela).getAllByRole('row').slice(1)
    expect(linhas.length).toBeGreaterThan(0)
    for (const l of linhas) { expect(within(l).getByText('Cancelado')).toBeTruthy(); expect(within(l).getByText('Loja')).toBeTruthy() }
  })
})

describe('link da loja', () => {
  const link = () => `/#pedido=${codificarPedido({
    codigo: 'NC-7K4PXM', criadoEm: new Date(Date.now() - 60_000).toISOString(), cliente: { nome: 'Joana Exemplo', cidade: 'Natal', uf: 'RN' },
    itens: [{ sku: 'NC05-ARE-G', quantidade: 1 }], cupom: null, pagamento: 'pix', pago: true,
  })}`

  it('sem sessão, entra na demonstração, importa, abre o pedido e limpa o endereço', async () => {
    const { roteador } = abrir(link())
    await titulo(/NC-7K4PXM/)
    expect(screen.getByText('Este pedido veio da loja.')).toBeTruthy()
    expect(roteador.state.location.hash).toBe('')
    expect((await servicos.pedidos.listar()).total).toBe(61)
  })

  it('link repetido abre o mesmo pedido', async () => {
    const endereco = link()
    await entrarNaNucleo()
    await servicos.receberPedidoDaLoja(endereco.slice('/#pedido='.length))
    abrir(endereco)
    expect(await screen.findByText(/nada foi repetido/)).toBeTruthy()
    expect((await servicos.pedidos.listar()).total).toBe(61)
  })

  it('link adulterado mostra erro e não importa', async () => {
    await entrarNaNucleo()
    abrir('/#pedido=eyJjb2RpZ28iOiJOQy0xIn0')
    expect(await screen.findByText(/incompleto ou foi alterado/)).toBeTruthy()
    expect((await servicos.pedidos.listar()).total).toBe(60)
  })
})

describe('link da loja aberto por outra empresa', () => {
  it('avisa e oferece a conta da Núcleo', async () => {
    await servicos.cadastrar({ nome: 'Ana', email: 'ana@exemplo.com', senha: 'segredo987', empresa: { nome: 'Doce Lar', segmento: 'alimentacao', vendePor: ['loja'], equipe: 'so-eu' } })
    const { usuario } = abrir(`/#pedido=${codificarPedido({
      codigo: 'NC-9ABCDE', criadoEm: new Date().toISOString(), cliente: { nome: 'Joana', cidade: 'Natal', uf: 'RN' }, itens: [{ sku: 'NC01-PRE-M', quantidade: 1 }], cupom: null, pagamento: 'cartao', pago: false,
    })}`)
    await usuario.click(await screen.findByRole('button', { name: 'Abrir na conta da Núcleo' }))
    await titulo(/NC-9ABCDE/)
    expect((await servicos.eu()).empresa.nome).toBe('Núcleo')
  })
})

describe('resto do painel', () => {
  it('Ctrl+K encontra um cliente e abre pelo teclado', async () => {
    await entrarNaNucleo()
    const { roteador } = abrir('/')
    await titulo('Painel')
    const usuario = userEvent.setup()
    await usuario.keyboard('{Control>}k{/Control}')
    await usuario.type(await screen.findByRole('combobox', { name: 'O que você procura' }), 'larissa')
    // Os pedidos dela aparecem antes; a pessoa desce até o cadastro.
    const opcao = await screen.findByRole('option', { name: /^Larissa Prado/ })
    for (let i = 0; i < 12 && opcao.getAttribute('aria-selected') !== 'true'; i++) await usuario.keyboard('{ArrowDown}')
    await usuario.keyboard('{Enter}')
    await waitFor(() => expect(roteador.state.location.pathname).toBe('/clientes/7'))
  })

  it('gráfico responde às setas e tem tabela', async () => {
    await entrarNaNucleo()
    const { usuario } = abrir('/?dias=7')
    const grafico = await screen.findByRole('application', { name: /Faturamento dos últimos 7 dias/ })
    grafico.focus()
    await usuario.keyboard('{End}')
    expect(screen.getAllByText(/pedidos? feitos?/).length).toBeGreaterThan(1)
    await usuario.click(screen.getByRole('button', { name: 'Ver em tabela' }))
    expect(within(screen.getByRole('region', { name: /em tabela/ })).getAllByRole('row')).toHaveLength(8)
  })

  it('repõe estoque e desfaz', async () => {
    await entrarNaNucleo()
    const { usuario } = abrir('/')
    await usuario.click(await screen.findByRole('button', { name: 'Repor Camiseta Essencial, Roxo, GG' }))
    await usuario.click(await screen.findByRole('button', { name: 'Somar ao estoque' }))
    const ver = async () => (await servicos.produtos.abrir(1)).variacoes.find((v) => v.sku === 'NC01-ROX-GG')?.estoque
    await waitFor(async () => expect(await ver()).toBe(12))
    await usuario.click(await screen.findByRole('button', { name: 'Desfazer' }))
    await waitFor(async () => expect(await ver()).toBe(2))
  })

  it('Operador vê a empresa só para leitura e não vê exclusão', async () => {
    await entrarNaNucleo(CONTA_OPERADOR)
    abrir('/configuracoes')
    await titulo('Configurações')
    expect(screen.queryByRole('button', { name: 'Salvar alterações' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Restaurar/ })).toBeNull()
  })
})
