import type { RouteObject } from 'react-router'
import { Aplicacao, ErroDeTela, PedeSessao, SoVisitante } from './Aplicacao'

export const rotas: RouteObject[] = [
  {
    element: <Aplicacao />,
    errorElement: <ErroDeTela />,
    hydrateFallbackElement: <p className="so-leitor">Carregando</p>,
    children: [
      {
        element: <SoVisitante />,
        children: [
          { path: '/entrar', lazy: async () => ({ Component: (await import('../telas/Entrada')).Entrada }) },
          { path: '/criar-empresa', lazy: async () => ({ Component: (await import('../telas/Cadastro')).Cadastro }) },
        ],
      },
      {
        element: <PedeSessao />,
        children: [
          { path: '/', lazy: async () => ({ Component: (await import('../telas/Painel')).Painel }) },
          { path: '/pedidos', lazy: async () => ({ Component: (await import('../telas/Pedidos')).Pedidos }) },
          { path: '/pedidos/novo', lazy: async () => ({ Component: (await import('../telas/NovoPedido')).NovoPedido }) },
          { path: '/pedidos/:id', lazy: async () => ({ Component: (await import('../telas/PedidoAberto')).PedidoAberto }) },
          { path: '/clientes', lazy: async () => ({ Component: (await import('../telas/Clientes')).Clientes }) },
          { path: '/clientes/:id', lazy: async () => ({ Component: (await import('../telas/ClienteAberto')).ClienteAberto }) },
          { path: '/produtos', lazy: async () => ({ Component: (await import('../telas/Produtos')).Produtos }) },
          { path: '/produtos/novo', lazy: async () => ({ Component: (await import('../telas/ProdutoAberto')).ProdutoNovo }) },
          { path: '/produtos/:id', lazy: async () => ({ Component: (await import('../telas/ProdutoAberto')).ProdutoAberto }) },
          { path: '/configuracoes', lazy: async () => ({ Component: (await import('../telas/Configuracoes')).Configuracoes }) },
          { path: '*', lazy: async () => ({ Component: (await import('../telas/NaoAchei')).NaoAchei }) },
        ],
      },
    ],
  },
]
