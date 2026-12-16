/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Unit tests (Vitest) só em src/; e2e/ é do Playwright.
  test: { include: ['src/**/*.test.ts'] },
  build: {
    rollupOptions: {
      // Página do spike de pose (G0) como segunda entrada.
      input: { main: 'index.html', spike: 'spike.html' },
    },
  },
})
