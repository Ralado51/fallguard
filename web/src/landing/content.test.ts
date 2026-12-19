import { describe, expect, it } from "vitest";
import { LANDING_CASES, LANDING_FAQ, LANDING_STEPS } from "./content";
import { MESSAGES } from "../i18n/messages";

describe("conteúdo da landing", () => {
  it("tem 4 passos, 6 eventos de demonstração com rótulos válidos e 10 perguntas", () => {
    expect(LANDING_STEPS).toHaveLength(4);
    expect(LANDING_CASES).toHaveLength(6);
    expect(LANDING_FAQ).toHaveLength(10);
    for (const c of LANDING_CASES) {
      for (const m of c.modes) expect(["LIVE", "REPLAY", "SYNTHETIC"]).toContain(m);
    }
  });
  it("todas as chaves existem em pt-BR e en", () => {
    const keys = [
      ...LANDING_STEPS.flatMap((s) => [s.title, s.text, s.illu]),
      ...LANDING_CASES.flatMap((c) => [c.title, c.text]),
      ...LANDING_FAQ.flatMap((f) => [f.q, f.a]),
    ];
    for (const lang of ["pt-BR", "en"] as const) {
      for (const k of keys) expect(MESSAGES[lang][k], `${lang} ${k}`).toBeTruthy();
    }
  });
});
