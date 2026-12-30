import '@fontsource-variable/sora'
import '@fontsource-variable/onest'
import './estilo/base.css'
import './estilo/pecas.css'
import './estilo/telas.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { rotas } from './aplicacao/rotas'

const raiz = document.getElementById('raiz')
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <RouterProvider router={createBrowserRouter(rotas)} />
    </StrictMode>,
  )
}
