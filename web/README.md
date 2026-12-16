# FallGuard — web

Frontend React + TypeScript + Vite. Instruções, estado e testes: [README da raiz](../README.md).

- `spike.html` → captura com pose local (MediaPipe) e detector por regras (`src/spike`, `src/pose`)
- `/care` → painel do cuidador em tempo real (SSE) (`src/care`)
- `scripts/` → assets do MediaPipe self-hosted, manifesto de amostras, fixtures sintéticas
- `e2e/` → Playwright (privacidade, câmera fake, /care contra o backend real)
