/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { htmlEntryPath, normalizePublicOrigin, renderOriginTags, renderRobots, renderSitemap } from './src/ui/publicOrigin.ts'

// API na mesma origem (CSP connect-src 'self'): /v1 → backend FastAPI local.
const API_TARGET = process.env.FG_API_TARGET ?? 'http://localhost:8000'
const proxy = { '/v1': { target: API_TARGET, changeOrigin: false } }

// https://vite.dev/config/
export default defineConfig(() => {
  const origin = normalizePublicOrigin(process.env.VITE_PUBLIC_ORIGIN ?? '')
  const noindex = process.env.FG_NOINDEX === '1'
  const publicOriginPlugin: Plugin = {
    name: 'fg-public-origin',
    transformIndexHtml(html, ctx) {
      return html.replace('<!-- fg:origin-tags -->', renderOriginTags({ origin, path: htmlEntryPath(ctx.path || '/') }))
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '').split('?')[0]
        if (url === '/robots.txt') {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end(renderRobots(origin, noindex))
          return
        }
        if (url === '/sitemap.xml') {
          const xml = renderSitemap(origin, noindex)
          if (xml) {
            res.setHeader('Content-Type', 'application/xml; charset=utf-8')
            res.end(xml)
            return
          }
        }
        next()
      })
    },
    generateBundle(_options, bundle) {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: renderRobots(origin, noindex) })
      const sitemap = renderSitemap(origin, noindex)
      if (sitemap) this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap })
      const banner = '/*! Partes adaptadas de Nolie (MIT) — Copyright (c) 2026 Equipe Nolie — ver licenses/nolie-MIT.txt */';
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk' && item.isEntry && !item.code.startsWith('/*! Partes adaptadas de Nolie')) {
          item.code = banner + '\n' + item.code;
        }
      }
    },
  }
  return {
  plugins: [react(), tailwindcss(), publicOriginPlugin],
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
  }
})
