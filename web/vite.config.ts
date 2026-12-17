/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// API na mesma origem (CSP connect-src 'self'): /v1 → backend FastAPI local.
const API_TARGET = process.env.FG_API_TARGET ?? 'http://localhost:8000'
const proxy = { '/v1': { target: API_TARGET, changeOrigin: false } }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
  // Unit tests (Vitest) só em src/; e2e/ é do Playwright.
  test: { include: ['src/**/*.test.ts'] },
  build: {
    rollupOptions: {
      // Página do spike de pose (G0) e captura web v1.2 como entradas adicionais.
      input: { main: 'index.html', spike: 'spike.html', capture: 'capture.html' },
    },
  },
})
