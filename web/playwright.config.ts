import { defineConfig } from "@playwright/test";

// FG_E2E_V12=0 roda a suíte v1.1 com TODAS as flags v1.2 desligadas (padrão: ligadas).
const V12 = process.env.FG_E2E_V12 !== "0";

export default defineConfig({
  testDir: "./e2e",
  testIgnore: V12 ? [] : ["**/v12-ux.spec.ts", "**/capture.spec.ts", "**/eval-mode.spec.ts", "**/landing.spec.ts", "**/platform.spec.ts", "**/notify.spec.ts", "**/ambient-camera.spec.ts", "**/rc21.spec.ts", "**/insights.spec.ts", "**/rc24.spec.ts", "**/rc28.spec.ts", "**/rc30.spec.ts", "**/rc31.spec.ts", "**/rc35.spec.ts", "**/rc36.spec.ts"],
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
      command: "./run-dev.sh",
      cwd: "../backend",
      // Limites de cobertura curtos SÓ nos testes (heartbeat de 2 s continua abaixo do stale).
      // Rate limiting alto nos testes: a suíte inteira parte do mesmo IP e cria muitas sessões.
      env: {
        FG_COVERAGE_STALE_S: "3",
        FG_COVERAGE_UNAVAILABLE_S: "5",
        FG_RATE_LIMIT_RPM: "1000",
        FG_RATE_LIMIT_SESSION_RPM: "1000",
        // v1.2: gateway v2, mobilidade e resumo LLM (sem chave → fallback determinístico).
        ...(V12 ? { FG_V12_AGENTS: "1", FG_V12_MOBILITY: "1", FG_LLM_ENABLED: "1" } : {}),
      },
      url: "http://localhost:8000/healthz",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      // Fixtures sintéticas garantidas antes do dev server (falha alto se não der).
      command: "npm run fixtures && npm run dev -- --port 5173 --strictPort",
      env: V12 ? { VITE_V12_UX: "1" } : {},
      url: "http://localhost:5173/spike.html",
      reuseExistingServer: true,
      // Clone limpo: gerar a fixture (uv instala numpy/imageio) + baixar o modelo leva minutos.
      timeout: 300_000,
    },
  ],
});
