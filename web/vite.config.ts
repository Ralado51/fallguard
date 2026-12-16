import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // Página do spike de pose (G0) como segunda entrada.
      input: { main: 'index.html', spike: 'spike.html' },
    },
  },
})
