/**
 * rc30 — agentes determinísticos visíveis: bloco "Como o FallGuard decidiu" no incidente,
 * diagrama na home, linha nos Insights. Dados reais; etapa sem dado diz "Não houve sinal desta fonte."
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";
const CONTRACT = resolve(import.meta.dirname, "../../contracts/v1.2/evidence-envelope.v2.json");
const BASE = (JSON.parse(readFileSync(CONTRACT, "utf8")) as { examples: Record<string, unknown>[] }).examples[0]!;

async function newSession(request: APIRequestContext) {
  const r = await request.post("/v1/demo/sessions");
  expect(r.status()).toBe(201);
  return (await r.json()) as { session_id: string; subject_ref: string; token: string; caregiver_token: string };
}

async function postV2(request: APIRequestContext, s: { session_id: string; subject_ref: string; token: string }, over: Record<string, unknown> = {}) {
  const env = {
    ...BASE,
    event_id: `evt-rc30-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    observed_at: new Date().toISOString(),
    provenance: { mode: "SYNTHETIC", ref: "fixture-rc30", hardware_verified: false },
    ...over,
  };
  const r = await request.post("/v1/v2/evidence", { headers: { Authorization: `Bearer ${s.token}` }, data: env });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()) as { incident_id: string | null };
}

test("rc30 incidente: bloco recolhido 'Como o FallGuard decidiu' com etapas, horário e regra", async ({ page, request }) => {
  const s = await newSession(request);
  const ack = await postV2(request, s);
  expect(ack.incident_id).toBeTruthy();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto(`/incidents/${ack.incident_id}`);
  const card = page.getByTestId("incident-agents");
  await expect(card).toBeVisible();
  await expect(card.getByTestId("incident-agents-summary")).toContainText(/etapa\(s\) com registro/);
  const toggle = page.getByTestId("incident-agents-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toContainText("Como o FallGuard decidiu");
  await expect(page.getByTestId("incident-agents-body")).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const body = page.getByTestId("incident-agents-body");
  await expect(body).toBeVisible();
  // Cobertura (coverage-rules-v2), evidência (celular), fusão (fusion-rules-v2), alerta e avisos.
  await expect(page.getByTestId("agent-step-coverage")).toContainText("Agente de cobertura");
  await expect(page.getByTestId("agent-step-coverage")).toContainText("coverage-rules-v2");
  await expect(page.getByTestId("agent-step-coverage")).toContainText(/\d{2}:\d{2}/);
  await expect(page.getByTestId("agent-step-evidence")).toContainText("Agentes de evidência".replace("evidência", "evidência"));
  await expect(page.getByTestId("agent-evidence-phone")).toContainText("impacto possível");
  await expect(page.getByTestId("agent-evidence-phone")).toContainText("SYNTHETIC");
  await expect(page.getByTestId("agent-evidence-board")).toContainText("Não houve sinal desta fonte.");
  await expect(page.getByTestId("agent-step-fusion")).toContainText("fusion-rules-v2");
  await expect(page.getByTestId("agent-step-alert")).toContainText("Regra de alerta");
  await expect(page.getByTestId("agent-step-notices")).toContainText(/Aviso por e-mail|enviado|simulado/);
  // Sem códigos crus no bloco.
  const text = await body.innerText();
  expect(text).not.toMatch(/fusion-v2:|ALERT_SENT|POSSIBLE_IMPACT|device:|quality:/);
  // Nada de número cru de destinatário.
  expect(text).not.toMatch(/\+?\d{10,}/);
});

test("rc30 incidente sem traces v2 (pedido manual): etapas sem dado não inventam sinal", async ({ page, request }) => {
  const s = await newSession(request);
  const inc = await (await request.post("/v1/incidents/manual", { headers: { Authorization: `Bearer ${s.token}` }, data: {} })).json();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto(`/incidents/${inc.incident_id}`);
  await page.getByTestId("incident-agents-toggle").click();
  await expect(page.getByTestId("agent-step-coverage")).toContainText("Não houve sinal desta fonte.");
  await expect(page.getByTestId("agent-step-fusion")).toContainText("Não houve sinal desta fonte.");
  await expect(page.getByTestId("agent-evidence-button")).toContainText("pedido de ajuda");
  await expect(page.getByTestId("agent-evidence-phone")).toContainText("Não houve sinal desta fonte.");
  await expect(page.getByTestId("agent-step-alert")).toContainText("Alerta de teste enviado ao painel");
  await expect(page.getByTestId("agent-step-alert")).toContainText("manual-help-v1");
  const text = await page.getByTestId("incident-agents-body").innerText();
  expect(text).not.toContain("coverage-rules-v2");
  expect(text).not.toContain("fusion-rules-v2");
});

test("rc30 incidente em EN: título e frases humanas", async ({ page, request }) => {
  const s = await newSession(request);
  const ack = await postV2(request, s);
  await page.addInitScript(([k, v]) => {
    localStorage.setItem(k, v);
    localStorage.setItem("fallguard.lang", "en");
  }, [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto(`/incidents/${ack.incident_id}`);
  await expect(page.getByTestId("incident-agents-toggle")).toContainText("How FallGuard decided");
  await page.getByTestId("incident-agents-toggle").click();
  await expect(page.getByTestId("agent-step-coverage")).toContainText("Coverage agent");
  await expect(page.getByTestId("agent-step-evidence")).toContainText("Evidence agents");
  await expect(page.getByTestId("agent-evidence-board")).toContainText("No signal came from this source.");
  await expect(page.getByTestId("agent-step-fusion")).toContainText("Fusion agent");
  await expect(page.getByTestId("agent-step-alert")).toContainText("Alert rule");
  await expect(page.getByTestId("agent-step-notices")).toContainText("Notices");
});

test("rc30 home: diagrama Cobertura → Evidência → Fusão → Alerta → Aviso em 'Conheça a tecnologia' (PT/EN)", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("landing-faq").locator("h3 button").filter({ hasText: "Conheça a tecnologia" }).click();
  const diagram = page.getByTestId("landing-agents-diagram");
  await expect(diagram).toBeVisible();
  await expect(page.getByTestId("landing-agents-flow")).toContainText("Cobertura");
  await expect(page.getByTestId("landing-agents-flow")).toContainText(/Cobertura\s*→\s*Evidência\s*→\s*Fusão\s*→\s*Alerta\s*→\s*Aviso/);
  for (const k of ["coverage", "evidence", "fusion", "alert", "notice"]) await expect(page.getByTestId(`landing-agent-${k}`)).toBeVisible();
  await expect(page.getByTestId("landing-agent-fusion")).toContainText("divergência nunca cancela");
  await page.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));
  await page.goto("/");
  await page.getByTestId("landing-faq").locator("h3 button").filter({ hasText: "Meet the technology" }).click();
  await expect(page.getByTestId("landing-agents-flow")).toContainText("Coverage");
  await expect(page.getByTestId("landing-agents-flow")).toContainText(/Coverage\s*→\s*Evidence\s*→\s*Fusion\s*→\s*Alert\s*→\s*Notice/);
  await expect(page.getByTestId("landing-agent-fusion")).toContainText("divergence never cancels");
});

test("rc30 Insights: 'O que os agentes fizeram nesta semana' com contagens reais", async ({ page, request }) => {
  const s = await newSession(request);
  await postV2(request, s);
  await request.post("/v1/incidents/manual", { headers: { Authorization: `Bearer ${s.token}` }, data: { reason: "rc30" } });
  const traces = await (await request.get("/v1/v2/agents/traces", { headers: { Authorization: `Bearer ${s.caregiver_token}` } })).json();
  const fused = (traces.traces as { agent: string; decision: string }[]).filter((t) => t.agent === "fusion" && t.decision === "fuse").length;
  const diverged = (traces.traces as { agent: string; decision: string }[]).filter((t) => t.agent === "fusion" && t.decision === "diverge").length;
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/insights");
  const line = page.getByTestId("insights-agents-line");
  await expect(line).toContainText("O que os agentes fizeram nesta semana");
  await expect(page.getByTestId("insights-agents-fused")).toHaveText(String(fused));
  await expect(page.getByTestId("insights-agents-diverged")).toHaveText(String(diverged));
  const incs = await (await request.get("/v1/incidents", { headers: { Authorization: `Bearer ${s.caregiver_token}` } })).json();
  const expectedNocov = (incs as { coverage_snapshot: Record<string, string> }[]).filter((i) => Object.values(i.coverage_snapshot).some((v) => v !== "AVAILABLE")).length;
  await expect(page.getByTestId("insights-agents-nocov")).toHaveText(String(expectedNocov));
  await expect(page.getByTestId("insights-agents-notices")).toHaveText(/^\d+$/);
  await expect(line).toContainText("sem IA");
  await page.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));
  await page.reload();
  await expect(line).toContainText("What the agents did this week");
});
