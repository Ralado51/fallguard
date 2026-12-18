import { describe, expect, it } from "vitest";
import { metaFor, routeKey, WARNING_EN, WARNING_PT } from "./routeMeta";

describe("metadados por rota", () => {
  it("mapeia rotas conhecidas e incidente dinâmico", () => {
    expect(routeKey("/")).toBe("/");
    expect(routeKey("/demo")).toBe("/demo");
    expect(routeKey("/care/")).toBe("/care");
    expect(routeKey("/monitor")).toBe("/monitor");
    expect(routeKey("/benchmark")).toBe("/benchmark");
    expect(routeKey("/incidents/inc-1")).toBe("incident");
    expect(routeKey("/desconhecida")).toBe("/");
  });

  it("traz aviso obrigatório e título distinto em pt-BR", () => {
    for (const path of ["/", "/demo", "/care", "/monitor", "/benchmark", "/incidents/inc-1"]) {
      const m = metaFor(path, "pt-BR");
      expect(m.description).toContain(WARNING_PT);
      expect(m.title).toContain("FallGuard");
      expect(m.path.startsWith("/")).toBe(true);
    }
    expect(metaFor("/incidents/inc-1", "pt-BR").path).toBe("/incidents/inc-1");
  });

  it("tem versão em inglês com o mesmo aviso", () => {
    const m = metaFor("/demo", "en");
    expect(m.description).toContain(WARNING_EN);
    expect(m.title).toContain("test mode");
  });
});
