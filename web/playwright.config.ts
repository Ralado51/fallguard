import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 180_000,
  // Serial: inferência em CPU é pesada; em paralelo a carga do modelo estoura o tempo.
  workers: 1,
  use: {
    baseURL: "http://localhost:5173",
    // Sem WebGL garantido em headless: o spike cai para delegate CPU.
  },
  webServer: [
    {
      // Backend real (armazenamento em memória: estado novo a cada execução).
      command: "uv run uvicorn app.main:app --port 8000",
      cwd: "../backend",
      url: "http://localhost:8000/healthz",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      // Fixtures sintéticas garantidas antes do dev server (falha alto se não der).
      command: "npm run fixtures && npm run dev -- --port 5173 --strictPort",
      url: "http://localhost:5173/spike.html",
      reuseExistingServer: true,
      // Clone limpo: gerar a fixture (uv instala numpy/imageio) + baixar o modelo leva minutos.
      timeout: 300_000,
    },
  ],
});
