import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { rotas } from '../../src/aplicacao/rotas'
import { CONTA_DEMO, servicos } from '../../src/servicos'

export async function entrarNaNucleo(conta = CONTA_DEMO) {
  await servicos.entrar(conta.email, conta.senha)
}
export function abrir(caminho = '/') {
  const roteador = createMemoryRouter(rotas, { initialEntries: [caminho] })
  render(<RouterProvider router={roteador} />)
  return { roteador, usuario: userEvent.setup() }
}
export const titulo = (nome: string | RegExp) => screen.findByRole('heading', { level: 1, name: nome }, { timeout: 8000 })
