/**
 * Contraste de TODOS os títulos e textos visíveis (WCAG AA: >= 4,5:1 normal; >= 3:1 texto
 * grande — >= 24 px ou >= 18,66 px em negrito), em todas as rotas públicas, incluindo
 * /spike.html. Também captura screenshots de comparação (em test-results, fora do Git).
 * Regressão coberta: h1/h2 claros sobre fundo claro no tema escuro do sistema.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";
const IMU_SAMPLE = process.env.FG_SAMPLE_IMU ?? resolve(import.meta.dirname, "../../data/samples/synthetic-imu-impact.csv");

test.beforeAll(() => {
  if (!existsSync(IMU_SAMPLE)) {
    throw new Error(`Fixture ausente: ${IMU_SAMPLE}. Rode \`npm run fixtures\` (testes não são pulados).`);
  }
});

type ContrastFailure = {
  route: string;
  tag: string;
  text: string;
  ratio: number;
  required: number;
  fontSize: number;
  fontWeight: number;
  color: string;
  background: string;
};

/** Verifica no navegador todos os elementos com texto direto visível. */
async function scanContrast(page: Page): Promise<ContrastFailure[]> {
  return page.evaluate(() => {
    const parse = (c: string): [number, number, number, number] => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return [0, 0, 0, 1];
      const parts = m[1].split(",").map((v) => parseFloat(v.trim()));
      return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
    };
    const blend = (fg: number[], bg: number[], a: number) => [
      fg[0] * a + bg[0] * (1 - a),
      fg[1] * a + bg[1] * (1 - a),
      fg[2] * a + bg[2] * (1 - a),
    ];
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: number[], b: number[]) => {
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const effectiveBackground = (el: Element): number[] => {
      const layers: [number[], number][] = [];
      let cur: Element | null = el;
      while (cur) {
        const [r, g, b, a] = parse(getComputedStyle(cur).backgroundColor);
        if (a > 0) layers.push([[r, g, b], a]);
        if (a >= 1) break;
        cur = cur.parentElement;
      }
      let bg = [255, 255, 255];
      for (let i = layers.length - 1; i >= 0; i--) {
        const [rgb, a] = layers[i];
        bg = blend(rgb, bg, a);
      }
      return bg;
    };

    const failures: ContrastFailure[] = [];
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      if (["SCRIPT", "STYLE", "NOSCRIPT", "TITLE", "META", "LINK"].includes(el.tagName)) continue;
      if (el.getAttribute("aria-hidden") === "true") continue;
      // Apenas texto direto do elemento (não repete o texto dos filhos).
      const direct = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? "")
        .join("")
        .replace(/\s+/g, " ")
        .trim();
      if (!direct) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right < 0 || rect.bottom < 0) continue; // skip-link fora da tela
      if (el.closest("[disabled]")) continue; // controles desabilitados são isentos (WCAG 1.4.3)

      const bg = effectiveBackground(el);
      // Opacidade acumulada (elemento + ancestrais) e alpha da cor.
      let opacity = 1;
      let node: Element | null = el;
      while (node && node !== document.documentElement) {
        opacity *= parseFloat(getComputedStyle(node).opacity || "1");
        node = node.parentElement;
      }
      const [r, g, b, a] = parse(cs.color);
      const alpha = a * opacity;
      const fg = blend([r, g, b], bg, alpha);
      const fontSize = parseFloat(cs.fontSize);
      const fontWeight = parseInt(cs.fontWeight, 10) || 400;
      const large = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
      const required = large ? 3.0 : 4.5;
      const got = ratio(fg, bg);
      if (got + 0.01 < required) {
        failures.push({
          route: location.pathname,
          tag: el.tagName.toLowerCase(),
          text: direct.slice(0, 60),
          ratio: Math.round(got * 100) / 100,
          required,
          fontSize,
          fontWeight,
          color: `rgb(${fg.map((v) => Math.round(v)).join(",")})`,
          background: `rgb(${bg.map((v) => Math.round(v)).join(",")})`,
        });
      }
    }
    return failures;
  });
}

async function newSession(page: Page) {
  const r = await page.request.post("/v1/demo/sessions");
  expect(r.status()).toBe(201);
  return (await r.json()) as { session_id: string; subject_ref: string; token: string; caregiver_token: string };
}

async function installSession(page: Page, s: object) {
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
}

function visionEvidence(s: { session_id: string; subject_ref: string }) {
  return {
    schema_version: "1.0",
    event_id: `evt-contrast-${Date.now()}`,
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    source: "VISION",
    input_mode: "SYNTHETIC",
    source_id: "synthetic-walk-fall-v1",
    observed_at: new Date().toISOString(),
    sequence: 1,
    quality: { state: "VALID", reasons: [] },
    kind: "POSSIBLE_POSTURE_TRANSITION",
    features: {
      trunk_orientation: "near_horizontal",
      tracking_state: "adequate",
      trunk_inclination_deg: 84.2,
      hip_drop_torso: 1.07,
      transition_s: 0.6,
      hold_s: 1.0,
      media_offset_s: 4.1,
      quality_rules: "quality-v1",
    },
    detector_version: "vision-rules-v1",
    provenance_ref: "manifest:synthetic-walk-fall-v1@sha256:0123456789ab",
  };
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const shot = await page.screenshot({ fullPage: true });
  expect(shot.length, `screenshot vazio em ${name}`).toBeGreaterThan(5_000);
  await testInfo.attach(`screen-${name}`, { body: shot, contentType: "image/png" });
  await page.screenshot({ path: testInfo.outputPath(`screens/${name}.png`), fullPage: true });
}

async function checkRoute(page: Page, testInfo: TestInfo, name: string, expectText: string) {
  await expect(page.getByText(expectText).first()).toBeVisible({ timeout: 30_000 });
  const failures = await scanContrast(page);
  expect(failures, `contraste abaixo do limite em /${name}: ${JSON.stringify(failures, null, 2)}`).toEqual([]);
  await capture(page, testInfo, name);
}

async function runAllRoutes(page: Page, testInfo: TestInfo) {
  // 1) /
  await page.goto("/");
  await checkRoute(page, testInfo, "home", "Como funciona em 3 passos");

  // 2) /demo
  await page.goto("/demo");
  await expect(page.getByTestId("demo-session-id")).toContainText("session-");
  await checkRoute(page, testInfo, "demo", "Demonstração");

  // Sessão com incidente para /care e /incidents/{id}
  const s = await newSession(page);
  const headers = { Authorization: `Bearer ${s.token}` };
  const rv = await page.request.post("/v1/evidence", { data: visionEvidence(s), headers });
  expect(rv.status()).toBe(201);
  const incId = (await rv.json()).incident_id as string;
  await installSession(page, s);

  // 3) /care (com incidente e cobertura)
  await page.goto("/care");
  await expect(page.getByTestId("incident-status")).toBeVisible({ timeout: 10_000 });
  await checkRoute(page, testInfo, "care", "Cobertura dos sensores");

  // 4) /monitor (com análise IMU e entrega)
  await page.goto("/monitor");
  await expect(page.getByText("Monitor de sensores")).toBeVisible();
  await page.getByTestId("imu-file").setInputFiles(IMU_SAMPLE);
  await expect(page.getByTestId("imu-delivery-state")).toContainText("Evidência aceita", { timeout: 15_000 });
  await checkRoute(page, testInfo, "monitor", "Janela analisada");

  // 5) /incidents/{id}
  await page.goto(`/incidents/${incId}`);
  await expect(page.getByTestId("incident-page-status")).toBeVisible({ timeout: 10_000 });
  await checkRoute(page, testInfo, "incident", "Timeline (append-only)");

  // 6) /benchmark
  await page.goto("/benchmark");
  await expect(page.getByTestId("benchmark-table")).toBeVisible({ timeout: 10_000 });
  await checkRoute(page, testInfo, "benchmark", "Benchmark (cenários sintéticos)");

  // 7) /spike.html
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("status")).toContainText("Modelo pronto", { timeout: 60_000 });
  await checkRoute(page, testInfo, "spike", "Spike: Pose Landmarker local");
}

test("contraste AA de todos os títulos e textos em todas as rotas (desktop, tema escuro do sistema)", async ({ page }, testInfo) => {
  // Emula o tema escuro do sistema — condição que antes fazia h1/h2 herdarem texto claro.
  await page.emulateMedia({ colorScheme: "dark" });
  await runAllRoutes(page, testInfo);
});

test("contraste AA em todas as rotas no celular (390x844)", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await runAllRoutes(page, testInfo);
});

test("contraste AA em inglês na home, /demo e /care", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));

  await page.goto("/");
  await checkRoute(page, testInfo, "home-en", "How it works in 3 steps");

  await page.goto("/demo");
  await expect(page.getByTestId("demo-session-id")).toContainText("session-", { timeout: 30_000 });
  await checkRoute(page, testInfo, "demo-en", "One-click synthetic flow");

  const s = await newSession(page);
  const headers = { Authorization: `Bearer ${s.token}` };
  const rv = await page.request.post("/v1/evidence", { data: visionEvidence(s), headers });
  expect(rv.status()).toBe(201);
  await installSession(page, s);

  await page.goto("/care");
  await expect(page.getByTestId("incident-status")).toBeVisible({ timeout: 10_000 });
  await checkRoute(page, testInfo, "care-en", "Sensor coverage");
});


test("contraste AA do cartão de tendências de mobilidade (v1.2, VITE_V12_UX=1)", async ({ page }, testInfo) => {
  // Entradas SINTÉTICAS/labels variados para exercitar o cartão com janelas e tendência.
  const s = await newSession(page);
  const auth = { Authorization: `Bearer ${s.token}` };
  const now = Date.now();
  const modes = ["LIVE", "SYNTHETIC"] as const;
  for (let i = 0; i < 2; i++) {
    const r = await page.request.post("/v1/v2/evidence", {
      headers: auth,
      data: {
        schema_version: "2.0",
        event_id: `evt-gait-contrast-${now}-${i}`,
        session_id: s.session_id,
        subject_ref: s.subject_ref,
        device_id: "galaxy-contrast",
        device_kind: "PHONE_ANDROID",
        body_position: "POCKET",
        source: "IMU",
        input_mode: modes[i],
        source_id: "contrast-gait-v1",
        observed_at: new Date(now - (2 - i) * 60_000).toISOString(),
        sequence: i + 1,
        clock_state: "UNSYNCED",
        clock_sync: { state: "UNSYNCED", source: "NONE" },
        capabilities: [{ sensor: "ACCEL", available: true, sampling_effective_hz: 50 }],
        sampling_effective_hz: 50,
        quality: { state: "VALID", reasons: [] },
        kind: "GAIT_WINDOW_SUMMARY",
        features: {
          steps_candidate: 40 + i * 5,
          cadence_spm: 100 + i * 4,
          regularity_band: i === 0 ? "MEDIUM" : "HIGH",
          oscillation_index: 0.12,
          window_s: 30,
          candidate: true,
        },
        detector_version: "mobility-rules-v1",
        rule_version: "mobility-rules-v1",
        refs: ["evt-contrast-0001"],
        provenance: { mode: modes[i], ref: "contrast-mobility-v1", hardware_verified: false },
      },
    });
    expect(r.status(), await r.text()).toBe(201);
  }
  await installSession(page, s);
  await page.goto("/care");
  const card = page.getByTestId("mobility-trends");
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.getByTestId("mobility-trends-window")).toHaveCount(2, { timeout: 15_000 });
  await expect(card.getByTestId("mobility-trends-trend")).toBeVisible();
  await expect(card).toContainText("candidato/experimental");
  const textLen = await card.evaluate((el) => (el.textContent ?? "").length);
  expect(textLen, "cartão de mobilidade sem texto para medir").toBeGreaterThan(50);
  const failures = await scanContrast(page);
  expect(failures, `contraste abaixo do limite no cartão de mobilidade: ${JSON.stringify(failures, null, 2)}`).toEqual([]);
  await capture(page, testInfo, "care-mobility-trends");
});
