import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // Configuração vazia de propósito: impede o Vite de carregar um postcss.config.js antigo que tenha ficado na pasta.
  css: { postcss: { plugins: [] } },
  server: { port: 5102, strictPort: true },
  preview: { port: 5102, strictPort: true },
})
