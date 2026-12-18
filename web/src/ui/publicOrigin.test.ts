import { describe, expect, it } from "vitest";
import { htmlEntryPath, normalizePublicOrigin, renderOriginTags, renderRobots, renderSitemap } from "./publicOrigin";
import { originUrls } from "./routeMeta";

describe("origem pública configurável (VITE_PUBLIC_ORIGIN)", () => {
  it("normaliza origem e rejeita esquema inválido", () => {
    expect(normalizePublicOrigin(undefined)).toBe("");
    expect(normalizePublicOrigin("  ")).toBe("");
    expect(normalizePublicOrigin("https://demo.example.org/")).toBe("https://demo.example.org");
    expect(() => normalizePublicOrigin("demo.example.org")).toThrow();
  });

  it("com origem: tags corretas e absolutas", () => {
    const tags = renderOriginTags({ origin: "https://demo.example.org", path: "/demo" });
    expect(tags).toContain('<link rel="canonical" href="https://demo.example.org/demo" />');
    expect(tags).toContain('<meta property="og:url" content="https://demo.example.org/demo" />');
    expect(tags).toContain('<meta property="og:image" content="https://demo.example.org/og-image.png" />');
    expect(tags).toContain('<meta name="twitter:image" content="https://demo.example.org/og-image.png" />');
    expect(htmlEntryPath("/spike.html")).toBe("/spike.html");
    expect(htmlEntryPath("/capture.html")).toBe("/capture.html");
    expect(htmlEntryPath("/")).toBe("/");
    expect(originUrls("/care", "https://demo.example.org")).toEqual({
      canonical: "https://demo.example.org/care",
      image: "https://demo.example.org/og-image.png",
    });
  });

  it("sem origem: omite canonical/og:url e mantém og:image relativo, sem URL absoluta", () => {
    const tags = renderOriginTags({ origin: "", path: "/" });
    expect(tags).not.toContain("canonical");
    expect(tags).not.toContain("og:url");
    expect(tags).not.toContain("http://");
    expect(tags).not.toContain("https://");
    expect(tags).toContain('<meta property="og:image" content="/og-image.png" />');
    expect(tags).toContain('<meta name="twitter:image" content="/og-image.png" />');
    expect(originUrls("/demo", "")).toEqual({ canonical: null, image: "/og-image.png" });
  });

  it("robots.txt e sitemap: sem origem omite Sitemap e não publica sitemap", () => {
    const robots = renderRobots("", false);
    expect(robots).toContain("Disallow: /v1/");
    expect(robots).toContain("Disallow: /care");
    expect(robots).not.toContain("Sitemap:");
    expect(robots).not.toContain("http");
    expect(renderSitemap("", false)).toBeNull();
  });

  it("com origem e sem noindex publica robots com Sitemap e sitemap mínimo", () => {
    const origin = "https://demo.example.org";
    expect(renderRobots(origin, false)).toContain(`Sitemap: ${origin}/sitemap.xml`);
    const xml = renderSitemap(origin, false)!;
    expect(xml).toContain(`<loc>${origin}/</loc>`);
    expect(xml).toContain(`<loc>${origin}/demo</loc>`);
    expect(xml).not.toContain("/care");
    expect(xml).not.toContain("/v1");
  });

  it("com FG_NOINDEX=1 (v1.2) não publica sitemap nem linha Sitemap", () => {
    const origin = "https://demo.example.org";
    expect(renderSitemap(origin, true)).toBeNull();
    const robots = renderRobots(origin, true);
    expect(robots).not.toContain("Sitemap:");
    expect(robots).toContain("Disallow: /v1/");
  });
});
