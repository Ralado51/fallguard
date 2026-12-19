import { describe, expect, it } from "vitest";
import { formatValidUntil } from "./sessionValidity";

describe("formatValidUntil", () => {
  it("formata expires_at em pt-BR e en com o ano", () => {
    const iso = "2026-06-15T12:00:00Z";
    expect(formatValidUntil(iso, "pt-BR")).toContain("2026");
    expect(formatValidUntil(iso, "en")).toContain("2026");
  });
  it("mantém o valor original se a data for inválida", () => {
    expect(formatValidUntil("não-é-data", "pt-BR")).toBe("não-é-data");
  });
});
