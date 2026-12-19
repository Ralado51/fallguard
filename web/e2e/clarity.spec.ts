/**
 * Passada de clareza: frase de estado no topo, nomes humanos, detalhes técnicos recolhidos
 * (aria-expanded, teclado), instruções por rota e overflow no mobile. pt-BR e en.
 */
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";
const IMU_SAMPLE = process.env.FG_SAMPLE_IMU ?? resolve(import.meta.dirname, "../../data/samples/synthetic-imu-impact.csv");

async function sessionWithIncident(request: import("@playwright/test").APIRequestContext) {
  const s = await (await request.post("/v1/demo/sessions")).json();
  const auth = { Authorization: `Bearer ${s.token}` };
  const now = new Date().toISOString();
  const ev = await request.post("/v1/evidence", {
    headers: auth,
    data: {
      schema_version: "1.0",
      event_id: `evt-clarity-${Date.now()}`,
      session_id: s.session_id,
      subject_ref: s.subject_ref,
      source: "VISION",
      input_mode: "SYNTHETIC",
      source_id: "synthetic-walk-fall-v1",
      observed_at: now,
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
    },
  });
  expect(ev.status()).toBe(201);
  return { session: s, incidentId: (await ev.json()).incident_id as string };
}

test("clareza pt-BR: frase de estado, nomes humanos, timeline simples e detalhes recolhidos", async ({ page, request }) => {
  const { session, incidentId } = await sessionWithIncident(request);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(session)] as const);

  await page.goto("/care");
  const hero = page.getByTestId("care-state-sentence");
  await expect(hero).toBeVisible();
  await expect(hero).toContainText(/Há um alerta em andamento|Sem monitoramento|Sensores ativos/);

  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (platform) {
    await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN");
    await expect(page.getByTestId("active-alert")).toContainText("Possível queda com Dona Lúcia (teste)");
    await page.getByTestId("incident-page-link").click();
    await expect(page).toHaveURL(new RegExp(`/incidents/${incidentId}`));
  } else {
    const card = page.getByTestId("incident").first();
    await card.getByRole("button", { name: /Ver timeline/ }).click();
    const tl = card.getByTestId("timeline");
    await expect(tl).toContainText("O que aconteceu, em ordem");
    await expect(tl).toContainText("O sistema recebeu um sinal de câmera.");
    await expect(tl).toContainText("O sistema detectou uma possível queda e pediu confirmação.");
    const toggle = card.getByTestId("timeline-tech-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(card.getByTestId("timeline-tech-body")).toBeHidden();
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(card.getByTestId("timeline-tech-body")).toBeVisible();
    await expect(card.getByTestId("timeline-tech-body")).toContainText("vision-rules-v1");
    await page.goto(`/incidents/${incidentId}`);
  }
  await expect(page.getByTestId("incident-state-sentence")).toContainText("Possível queda: a pessoa precisa confirmar se está bem.");
  if (platform) {
    await expect(page.getByTestId("incident-page-timeline")).toContainText("Sistema pediu confirmação à pessoa");
    await expect(page.getByTestId("incident-page-timeline")).toContainText("Sinal de Câmera recebido");
    await page.getByTestId("incident-tech-toggle").click();
  } else {
    await expect(page.getByTestId("incident-page-timeline")).toContainText("O sistema detectou uma possível queda e pediu confirmação.");
  }
  const itoggle = page.getByTestId("incident-timeline-tech-toggle");
  await expect(itoggle).toHaveAttribute("aria-expanded", "false");
  await itoggle.click();
  await expect(itoggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("incident-timeline-tech-body")).toContainText("POSSIBLE_POSTURE_TRANSITION");

  // /demo: 3 passos e sessão simples com detalhes recolhidos
  await page.goto("/demo");
  await expect(page.getByTestId("demo-intro")).toContainText("O que vai acontecer em 3 passos");
  await expect(page.getByTestId("demo-session-id")).toContainText("expira");
  await expect(page.getByTestId("demo-session-tech-toggle")).toHaveAttribute("aria-expanded", "false");
  await page.getByTestId("demo-session-tech-toggle").click();
  await expect(page.getByTestId("demo-session-tech-body")).toContainText(session.session_id);

  // /monitor
  await page.goto("/monitor");
  await expect(page.getByTestId("monitor-intro")).toContainText("replay de sensor de movimento");
  await page.getByTestId("imu-file").setInputFiles(IMU_SAMPLE);
  await expect(page.getByTestId("imu-plain-result")).toContainText(/queda|não viu|não é válida/i, { timeout: 15_000 });
  await expect(page.getByTestId("imu-analysis-tech-toggle")).toHaveAttribute("aria-expanded", "false");

  // /benchmark
  await page.goto("/benchmark");
  await expect(page.getByTestId("benchmark-intro")).toContainText("dados inventados");
  await expect(page.getByTestId("benchmark-denominators")).toContainText("casos de queda");
  await expect(page.getByTestId("benchmark-table")).toBeVisible();

  // / e /spike /capture
  await page.goto("/");
  if ((await page.getByTestId("landing-header").count()) > 0) {
    await expect(page.getByTestId("landing-badge")).toContainText(/protótipo experimental/i);
    await expect(page.getByTestId("landing-enter")).toBeVisible();
    await expect(page.getByTestId("landing-anchor-how")).toBeVisible();
  } else {
    await expect(page.getByTestId("home-plain")).toContainText("O que é:");
    await expect(page.getByTestId("home-plain")).toContainText("Para quem é:");
    await expect(page.getByTestId("home-plain")).toContainText("O que NÃO é:");
    await expect(page.getByTestId("home-role-caregiver").or(page.getByRole("link", { name: "Abrir a demonstração", exact: true })).first()).toBeVisible();
  }
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("spike-intro")).toContainText("leitura de pose");
  await expect(page.getByTestId("spike-steps")).toContainText("Escolha um vídeo");
  await page.goto("/capture.html");
  await expect(page.getByTestId("capture-intro")).toContainText("sensores de movimento do celular");
  await expect(page.getByTestId("capture-steps")).toContainText("Deixe a tela ligada");
});

test("clareza en: frases e instruções em inglês nas rotas principais", async ({ page, request }) => {
  const { session, incidentId } = await sessionWithIncident(request);
  await page.addInitScript(([k, v]) => {
    localStorage.setItem(k, v);
    localStorage.setItem("fallguard.lang", "en");
  }, [SESSION_KEY, JSON.stringify(session)] as const);

  await page.goto("/");
  if ((await page.getByTestId("landing-header").count()) > 0) {
    await expect(page.getByTestId("landing-enter")).toHaveText("Enter the platform");
    await expect(page.getByTestId("landing-anchor-faq")).toBeVisible();
  } else {
    await expect(page.getByTestId("home-plain")).toContainText("What it is:");
    await expect(page.getByTestId("home-plain")).toContainText("What it is NOT:");
  }
  await page.goto("/demo");
  await expect(page.getByTestId("demo-intro")).toContainText("What will happen in 3 steps");
  await page.goto("/care");
  await expect(page.getByTestId("care-state-sentence")).toContainText(/active alert|No monitoring|Sensors active/);
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN");
    await page.getByTestId("incident-page-link").click();
    await expect(page).toHaveURL(new RegExp(`/incidents/${incidentId}`));
    await expect(page.getByTestId("incident-page-timeline")).toContainText("Signal from Camera received");
    await expect(page.getByTestId("incident-page-timeline")).toContainText("System asked the person for confirmation");
  } else {
    const card = page.getByTestId("incident").first();
    await card.getByRole("button", { name: /Show timeline/ }).click();
    await expect(card.getByTestId("timeline")).toContainText("What happened, in order");
    await expect(card.getByTestId("timeline")).toContainText("The system received a signal from camera.");
    await page.goto(`/incidents/${incidentId}`);
  }
  await expect(page.getByTestId("incident-state-sentence")).toContainText("Possible fall: the person needs to confirm they are fine.");
  await page.goto("/monitor");
  await expect(page.getByTestId("monitor-intro")).toContainText("motion-sensor replay");
  await page.goto("/benchmark");
  await expect(page.getByTestId("benchmark-intro")).toContainText("made-up data");
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("spike-intro")).toContainText("pose reading");
  await page.goto("/capture.html");
  await expect(page.getByTestId("capture-intro")).toContainText("phone motion sensors");
});

test("mobile: sem rolagem horizontal nas telas com clareza e detalhes abertos", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { session, incidentId } = await sessionWithIncident(request);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(session)] as const);
  const noOverflow = async () => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, `overflow horizontal em ${page.url()}`).toBeLessThanOrEqual(1);
  };
  await page.goto("/");
  await noOverflow();
  await page.goto("/demo");
  await page.getByTestId("demo-session-tech-toggle").click();
  await noOverflow();
  await page.goto("/care");
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await page.getByTestId("care-tech-toggle").click();
    await noOverflow();
    await page.goto(`/incidents/${incidentId}`);
  } else {
    const card = page.getByTestId("incident").first();
    await card.getByRole("button", { name: /Ver timeline/ }).click();
    await card.getByTestId("timeline-tech-toggle").click();
    await noOverflow();
    await page.goto(`/incidents/${incidentId}`);
  }
  if ((await page.getByTestId("platform-header").count()) > 0) await page.getByTestId("incident-tech-toggle").click();
  await page.getByTestId("incident-timeline-tech-toggle").click();
  await noOverflow();
  await page.goto("/monitor");
  await page.getByTestId("imu-file").setInputFiles(IMU_SAMPLE);
  await expect(page.getByTestId("imu-plain-result")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("imu-analysis-tech-toggle").click();
  await noOverflow();
  await page.goto("/benchmark");
  await noOverflow();
  await page.goto("/spike.html?delegate=cpu");
  await noOverflow();
  await page.goto("/capture.html");
  await noOverflow();
});
