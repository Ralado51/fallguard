#!/usr/bin/env node
/**
 * rc37 — regenera os prints do manual (/manual) em web/public/manual/*.webp.
 * Usa uma sessão de teste local, mascara o QR com um exemplo inválido e nunca expõe token.
 * Sobe backend e Vite dev se não estiverem rodando; encerra só o que subiu.
 */
import { spawn } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import qrcode from "qrcode-generator";

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, "..");
const rootDir = path.resolve(webDir, "..");
const outDir = path.join(webDir, "public", "manual");
const API = process.env.FG_MANUAL_API ?? "http://localhost:8000";
const WEB = process.env.FG_MANUAL_WEB ?? "http://localhost:5173";
const spawned = [];

async function reachable(url) {
  try {
    const r = await fetch(url);
    return r.ok;
  } catch {
    return false;
  }
}
async function waitFor(url, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await reachable(url)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`servidor não respondeu a tempo: ${url}`);
}
async function ensureServers() {
  if (!(await reachable(`${API}/healthz`))) {
    const child = spawn("./run-dev.sh", [], {
      cwd: path.join(rootDir, "backend"),
      env: { ...process.env, FG_V12_AGENTS: "1", FG_V12_MOBILITY: "1", FG_SESSION_TTL_HOURS: "720" },
      detached: true,
      stdio: "ignore",
    });
    spawned.push(child);
    await waitFor(`${API}/healthz`, 120_000);
  }
  if (!(await reachable(`${WEB}/spike.html`))) {
    const child = spawn("npm", ["run", "dev", "--", "--port", "5173", "--strictPort"], {
      cwd: webDir,
      env: { ...process.env, VITE_V12_UX: "1" },
      detached: true,
      stdio: "ignore",
    });
    spawned.push(child);
    await waitFor(`${WEB}/spike.html`, 120_000);
  }
}
function stopServers() {
  for (const child of spawned) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* já encerrado */
    }
  }
}

async function postJson(url, body, token) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`POST ${url} -> HTTP ${r.status}: ${await r.text()}`);
  return r.json();
}

async function heartbeat(session, opts) {
  const sensors =
    opts.device_kind === "WEBCAM"
      ? [{ sensor: "POSE", available: true, sampling_effective_hz: 30 }]
      : [
          { sensor: "ACCEL", available: true, sampling_effective_hz: 50 },
          { sensor: "BARO", available: false, sampling_effective_hz: null },
        ];
  await postJson(
    `${API}/v1/v2/coverage/heartbeat`,
    {
      schema_version: "2.0",
      session_id: session.session_id,
      device_id: opts.device_id,
      device_kind: opts.device_kind,
      body_position: opts.body_position,
      sensors,
      clock_state: "SYNCED",
      sent_at: new Date().toISOString(),
      sequence: opts.sequence ?? 1,
      active: opts.active,
      quality: { state: "VALID", reasons: [] },
    },
    session.token,
  );
}

function cameraLink(session) {
  const payload = {
    v: 1,
    session_id: session.session_id,
    subject_ref: session.subject_ref,
    token: session.token,
    device_id: "camera-ambiente",
    body_position: "FULL_BODY",
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${WEB}/spike.html?delegate=cpu#pair=${encoded}`;
}

async function screenshot(page, locator, file, opts = {}) {
  const target = path.join(outDir, file);
  const options = { path: target, type: "webp", quality: opts.quality ?? 72, ...opts };
  if (locator) await locator.screenshot(options);
  else await page.screenshot(options);
  const size = statSync(target).size;
  console.log(`${file}: ${Math.round(size / 1024)} KB`);
  if (size > 300 * 1024) throw new Error(`${file} passou de 300 KB (${size} bytes)`);
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  await ensureServers();
  const browser = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  try {
    const session = await postJson(`${API}/v1/demo/sessions`, {});
    await heartbeat(session, { device_id: "phone-manual", device_kind: "PHONE_ANDROID", body_position: "POCKET", active: true });
    await heartbeat(session, { device_id: "watch-manual", device_kind: "WEAR_OS", body_position: "WRIST", active: false });
    await heartbeat(session, { device_id: "camera-manual", device_kind: "WEBCAM", body_position: "FULL_BODY", active: true });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.grantPermissions(["camera"]);
    await context.addInitScript(([k, v]) => {
      localStorage.setItem(k, v);
      localStorage.setItem("fallguard.lang", "pt-BR");
    }, ["fallguard.demoSession", JSON.stringify(session)]);

    // 1) Chip de Sensores (ativo e sem sinal)
    const care = await context.newPage();
    await care.goto(`${WEB}/care`);
    await care.getByTestId("platform-header").waitFor();
    await care.getByTestId("sensors-chip-name-PHONE_ANDROID").waitFor({ state: "visible" });
    await care.waitForTimeout(200);
    await screenshot(care, null, "sensors-chip.webp", { quality: 78, clip: { x: 0, y: 0, width: 1440, height: 320 } });

    // 2) Modal de Sensores com QR de exemplo inválido (sem token nem link real)
    await care.getByTestId("sensor-modal-open").click();
    await care.getByTestId("sensor-modal-dialog").waitFor();
    const qr = qrcode(0, "M");
    qr.addData("https://example.invalid/qr-de-exemplo");
    qr.make();
    const exampleSvg = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    await care.evaluate((svg) => {
      const el = document.querySelector('[data-testid="sensor-modal-qr"]');
      if (el) el.innerHTML = svg;
    }, exampleSvg);
    await screenshot(care, care.getByTestId("sensor-modal-dialog"), "sensor-modal.webp", { quality: 80 });
    await care.keyboard.press("Escape");

    // 3) Incidente com "Como o FallGuard decidiu"
    const incident = await postJson(
      `${API}/v1/incidents/manual`,
      { reason: "manual de uso" },
      session.token,
    );
    const incidentPage = await context.newPage();
    await incidentPage.goto(`${WEB}/incidents/${incident.incident_id}`);
    await incidentPage.getByTestId("incident-human-title").waitFor();
    await incidentPage.getByTestId("notification-status").waitFor();
    await incidentPage.waitForTimeout(800);
    await incidentPage.getByTestId("incident-agents-toggle").click();
    await incidentPage.getByTestId("incident-agents-body").waitFor({ state: "visible" });
    await incidentPage.waitForTimeout(300);
    await screenshot(incidentPage, null, "incident-agents.webp", { quality: 68, fullPage: true });

    // 4) Status dos avisos (status + ações do incidente)
    const actions = incidentPage.locator("section[aria-label]").filter({ has: incidentPage.getByTestId("notification-status") }).first();
    await screenshot(incidentPage, actions, "notification-status.webp", { quality: 80 });

    // 5) Sem cobertura (sessão sem nenhum aparelho)
    const empty = await postJson(`${API}/v1/demo/sessions`, {});
    const emptyContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await emptyContext.addInitScript(([k, v]) => {
      localStorage.setItem(k, v);
      localStorage.setItem("fallguard.lang", "pt-BR");
    }, ["fallguard.demoSession", JSON.stringify(empty)]);
    const emptyPage = await emptyContext.newPage();
    await emptyPage.goto(`${WEB}/care`);
    await emptyPage.getByTestId("sensors-chip-no-coverage").waitFor();
    await emptyPage.waitForTimeout(200);
    await screenshot(emptyPage, null, "no-coverage.webp", {
      quality: 78,
      clip: { x: 0, y: 0, width: 1280, height: 520 },
    });
    await emptyContext.close();

    // 6) /spike com a câmera (câmera fake do Chromium; nenhuma imagem sai do aparelho)
    const spikeContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await spikeContext.grantPermissions(["camera"]);
    const spike = await spikeContext.newPage();
    await spike.goto(cameraLink(session));
    await spike.waitForFunction(
      () => (document.querySelector('[data-testid="status"]')?.textContent ?? "").includes("Modelo pronto"),
      null,
      { timeout: 90_000 },
    );
    await spike.getByTestId("spike-start-camera").click();
    await spike.getByTestId("ambient-camera-indicator").filter({ hasText: "Câmera ativa" }).waitFor({ timeout: 30_000 });
    await spike.waitForTimeout(1500);
    await screenshot(spike, null, "ambient-camera.webp", { quality: 78, clip: { x: 0, y: 0, width: 1280, height: 650 } });
    await spikeContext.close();

    // 7) Ilustração da tela do app Android (não há emulador/aparelho neste ambiente)
    const art = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
    const artPage = await art.newPage();
    await artPage.setContent(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
      *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#052b2e;color:#052b2e;display:flex;justify-content:center;padding:18px}
      .phone{width:354px;min-height:720px;background:#f2f6f7;border-radius:30px;padding:22px 18px;display:flex;flex-direction:column;gap:14px;border:6px solid #0d5c61;position:relative}
      .tag{position:absolute;top:8px;right:12px;background:#fff4e5;color:#8a5200;border:1px solid #8a5200;border-radius:999px;padding:3px 9px;font-size:11px;font-weight:700}
      .brand{display:flex;align-items:center;gap:10px;margin-top:8px}.brand strong{font-size:23px;color:#052b2e}.brand small{display:block;font-size:11px;color:#45595e;font-weight:500}
      .notice{background:#e2f1f1;border:1px solid #8ff7ec;border-radius:12px;padding:10px 12px;font-size:13px;font-weight:600;color:#052b2e}
      label{font-size:13px;font-weight:700;color:#052b2e;display:block;margin-bottom:4px}
      .field{background:#fff;border:1px solid #c2d3d6;border-radius:10px;padding:11px 12px;font-size:14px;color:#45595e}
      .btn{border-radius:999px;padding:13px 14px;font-size:15px;font-weight:700;text-align:center;border:2px solid #0d5c61}
      .primary{background:#0d5c61;color:#fff}.soft{background:#e2f1f1;color:#052b2e}
      .status{background:#fff;border:1px solid #c2d3d6;border-radius:12px;padding:11px 12px;font-size:13px;line-height:1.4;color:#45595e}
      .muted{font-size:12px;color:#45595e;line-height:1.4}
    </style></head><body><div class="phone">
      <span class="tag">Ilustração · não é captura do app</span>
      <div class="brand"><svg width="38" height="38" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5 9 11v12c0 10 6.4 16.6 15 20 8.6-3.4 15-10 15-20V11L24 5Z" fill="#0d5c61"/><path d="M14 25h7l3-8 4 15 3-7h4" fill="none" stroke="#8ff7ec" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><span><strong>FallGuard</strong><small>Protótipo experimental</small></span></div>
      <div class="notice">Protótipo experimental · não aciona emergência</div>
      <div><label>Parear pelo painel</label><div class="btn primary">Ler QR do painel</div></div>
      <div><label>Colar link do QR</label><div class="field">Cole aqui o link copiado do painel</div></div>
      <div class="btn soft">Enviar ao relógio</div>
      <div class="btn soft">Iniciar coleta</div>
      <div class="btn soft">Parar coleta</div>
      <div class="status">Status: aguardando a leitura do QR do painel.</div>
      <p class="muted">O app é um build de depuração. O token fica só em memória e nunca aparece em log, aviso ou arquivo.</p>
    </div></body></html>`);
    await artPage.waitForTimeout(150);
    await screenshot(artPage, artPage.locator(".phone"), "android-app-illustration.webp", { quality: 82 });
    await art.close();
  } finally {
    await browser.close();
    stopServers();
  }
}

main().catch((e) => {
  stopServers();
  console.error(e);
  process.exit(1);
});
