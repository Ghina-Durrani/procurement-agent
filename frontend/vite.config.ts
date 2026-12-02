import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  // The browser calls /api on the page's own origin, so the session cookie is first-party
  // and SameSite=Strict (D-011). Vite forwards those calls to the backend.
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Node's fetch needs an absolute URL; MSW handlers in the tests use this base.
    env: { VITE_API_BASE_URL: 'http://127.0.0.1:8000' },
  },
})
