import { describe, expect, it } from "vitest";
import { MESSAGES } from "./messages";

describe("mensagens i18n pt-BR/en", () => {
  it("pt-BR e en têm exatamente as mesmas chaves", () => {
    const pt = Object.keys(MESSAGES["pt-BR"]).sort();
    const en = Object.keys(MESSAGES.en).sort();
    expect(en).toEqual(pt);
  });

  it("rótulos de estado não repetem o código nem são vazios", () => {
    for (const lang of ["pt-BR", "en"] as const) {
      const dict = MESSAGES[lang];
      for (const code of ["CANDIDATE", "CHECK_IN", "ALERT_PENDING", "ALERT_SENT", "RECEIVED", "ACKNOWLEDGED", "RESOLVED"]) {
        const label = dict[`care.status.${code}`];
        expect(label, `${lang} care.status.${code}`).toBeTruthy();
        expect(label.startsWith(code), `${lang} care.status.${code} repete o código`).toBe(false);
        expect(label).not.toContain(`${code}:`);
        expect(label).not.toContain(`${code} `);
      }
    }
  });

  it("conexão e último heartbeat têm textos próprios em pt-BR e en", () => {
    expect(MESSAGES["pt-BR"]["care.conn.live"]).toBe("● Painel conectado ao servidor");
    expect(MESSAGES["pt-BR"]["care.conn.last"]).toBe(" · última atualização do servidor {time}");
    expect(MESSAGES.en["care.conn.live"]).toBe("● Dashboard connected to the server");
    expect(MESSAGES.en["care.conn.last"]).toBe(" · last server update {time}");
    expect(MESSAGES["pt-BR"]["care.v2.coverage.last_heartbeat_title"]).toContain("Último heartbeat");
    expect(MESSAGES.en["care.v2.coverage.last_heartbeat_title"]).toContain("Last heartbeat");
    expect(MESSAGES["pt-BR"]["care.v2.coverage.no_heartbeat"]).toContain("Nenhum heartbeat");
    expect(MESSAGES.en["care.v2.coverage.no_heartbeat"]).toContain("No heartbeat");
  });

  it("resumo e página de incidente têm chaves de limites e transição em ambos os idiomas", () => {
    expect(MESSAGES["pt-BR"]["summary.limits"]).toBe("Limites e ausências:");
    expect(MESSAGES.en["summary.limits"]).toBe("Limits and absences:");
    for (const lang of ["pt-BR", "en"] as const) {
      for (const k of [
        "incident.title",
        "incident.timeline_title",
        "incident.transition",
        "incident.fusion",
        "incident.evidence",
        "care.timeline.reasons",
        "brand.subtitle",
      ]) {
        expect(MESSAGES[lang][k], `${lang} ${k}`).toBeTruthy();
      }
    }
  });
});
