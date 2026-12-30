import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [react()],
        css: { postcss: { plugins: [] } },
        test: {
          name: 'web',
          include: ['tests/web/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['tests/web/preparar.ts'],
          env: { VITE_API_URL: '', VITE_LOJA_URL: 'https://loja.exemplo.com' },
          testTimeout: 20_000,
        },
      },
      './server/vitest.config.ts',
    ],
  },
})
