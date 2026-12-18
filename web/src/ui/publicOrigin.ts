/**
 * Origem pública configurável em build (VITE_PUBLIC_ORIGIN, padrão vazio).
 * - Com origem: canonical, og:url, og:image/twitter:image absolutos, Sitemap no robots.txt e
 *   sitemap.xml publicado (exceto com FG_NOINDEX=1, que não publica sitemap).
 * - Sem origem: omite canonical, og:url e sitemap; og:image/twitter:image ficam relativos.
 * Nenhuma origem fixa (host) é embutida no código.
 */

export function normalizePublicOrigin(raw: string | undefined | null): string {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) {
    throw new Error("VITE_PUBLIC_ORIGIN deve começar com http:// ou https://");
  }
  return v;
}

export interface OriginTagsInput {
  origin: string;
  path: string;
}

/** Tags de cabeçalho geradas para uma página HTML (canonical/og:url/og:image/twitter:image). */
export function renderOriginTags({ origin, path }: OriginTagsInput): string {
  const cleanPath = path === "" ? "/" : path;
  const image = origin ? `${origin}/og-image.png` : "/og-image.png";
  const lines: string[] = [];
  if (origin) {
    const url = `${origin}${cleanPath}`;
    lines.push(`    <link rel="canonical" href="${url}" />`);
    lines.push(`    <meta property="og:url" content="${url}" />`);
  }
  lines.push(`    <meta property="og:image" content="${image}" />`);
  lines.push(`    <meta name="twitter:image" content="${image}" />`);
  return lines.join("\n");
}

/** robots.txt: bloqueia /v1/ e /care; linha Sitemap só com origem e sem FG_NOINDEX=1. */
export function renderRobots(origin: string, noindex: boolean): string {
  const lines = ["User-agent: *", "Disallow: /v1/", "Disallow: /care"];
  if (origin && !noindex) lines.push("", `Sitemap: ${origin}/sitemap.xml`);
  return lines.join("\n") + "\n";
}

/** sitemap.xml mínimo com rotas públicas; null quando não deve ser publicado. */
export function renderSitemap(origin: string, noindex: boolean): string | null {
  if (!origin || noindex) return null;
  const routes = ["/", "/demo", "/monitor", "/benchmark"];
  const urls = routes.map((r) => `  <url><loc>${origin}${r}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** Caminho canônico da página HTML de entrada (usado nos metadados estáticos). */
export function htmlEntryPath(requestPath: string): string {
  if (requestPath.endsWith("/spike.html")) return "/spike.html";
  if (requestPath.endsWith("/capture.html")) return "/capture.html";
  return "/";
}
