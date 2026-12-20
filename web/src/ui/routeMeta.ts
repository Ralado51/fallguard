/**
 * Metadados por rota (title, description, canonical, Open Graph, Twitter card, theme-color).
 * Textos sempre trazem o aviso: protótipo experimental · modo de teste · não é dispositivo
 * médico · não previne quedas. Nenhuma métrica ou claim clínico.
 */
import type { Lang } from "../i18n/messages";
import { normalizePublicOrigin } from "./publicOrigin";

export const SITE_NAME = "FallGuard";
export const THEME_COLOR = "#17548a";
export const OG_IMAGE_PATH = "/og-image.png";
export const WARNING_PT =
  "protótipo experimental · modo de teste · não é dispositivo médico · não previne quedas";
export const WARNING_EN =
  "experimental prototype · test mode · not a medical device · does not prevent falls";

export interface RouteMeta {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
}

const PT: Record<string, { title: string; description: string }> = {
  "/": {
    title: "FallGuard — protótipo experimental (modo de teste)",
    description:
      "FallGuard reúne evidências de visão e movimento, mostra a cobertura de cada sensor e acompanha o pedido de ajuda — protótipo experimental · modo de teste · não é dispositivo médico · não previne quedas.",
  },
  "/demo": {
    title: "Demonstração — FallGuard (modo de teste)",
    description:
      "Sessão isolada de demonstração sem login nem dados pessoais, com fluxo SYNTHETIC rotulado — protótipo experimental · modo de teste · não é dispositivo médico · não previne quedas.",
  },
  "/care": {
    title: "Painel do cuidador — FallGuard (modo de teste)",
    description:
      "Painel do cuidador em tempo real: cobertura dos sensores, incidente de teste, check-in, reconhecimento e resolução — protótipo experimental · modo de teste · não é dispositivo médico · não previne quedas.",
  },
  "/monitor": {
    title: "Monitor IMU — FallGuard (modo de teste)",
    description:
      "Replay local de série IMU com rótulo de origem (REPLAY/SYNTHETIC/LIVE), análise da janela e entrega — protótipo experimental · modo de teste · não é dispositivo médico · não previne quedas.",
  },
  "/technology": {
    title: "Tecnologia — FallGuard (protótipo experimental)",
    description:
      "Como o FallGuard funciona: cobertura, evidência, fusão, alerta e avisos determinísticos, privacidade sem upload de imagem, hardware FallGuard Edge e itens experimentais — protótipo sem validação clínica.",
  },
  "/benchmark": {
    title: "Benchmark sintético — FallGuard (modo de teste)",
    description:
      "Benchmark reprodutível com cenários SYNTHETIC autorais, denominadores e limitações — protótipo experimental · modo de teste · não é dispositivo médico · não previne quedas.",
  },
  "/manual": {
    title: "Manual do usuário — FallGuard (modo de teste)",
    description:
      "Manual visual do FallGuard: começar, conectar aparelhos, ler o painel, incidentes, avisos e problemas comuns — protótipo experimental · modo de teste · não é dispositivo médico · não previne quedas.",
  },
  incident: {
    title: "Incidente — FallGuard (modo de teste)",
    description:
      "Linha do tempo de um incidente de teste com evidências, regras e ações humanas — protótipo experimental · modo de teste · não é dispositivo médico · não previne quedas.",
  },
};

const EN: Record<string, { title: string; description: string }> = {
  "/": {
    title: "FallGuard — experimental prototype (test mode)",
    description:
      "FallGuard combines vision and motion evidence, shows sensor coverage and tracks help requests — experimental prototype · test mode · not a medical device · does not prevent falls.",
  },
  "/demo": {
    title: "Demo — FallGuard (test mode)",
    description:
      "Isolated demo session without login or personal data, with a labelled SYNTHETIC flow — experimental prototype · test mode · not a medical device · does not prevent falls.",
  },
  "/care": {
    title: "Caregiver panel — FallGuard (test mode)",
    description:
      "Real-time caregiver panel: sensor coverage, test incident, check-in, acknowledgement and resolution — experimental prototype · test mode · not a medical device · does not prevent falls.",
  },
  "/monitor": {
    title: "IMU monitor — FallGuard (test mode)",
    description:
      "Local IMU series replay with source label (REPLAY/SYNTHETIC/LIVE), window analysis and delivery — experimental prototype · test mode · not a medical device · does not prevent falls.",
  },
  "/technology": {
    title: "Technology — FallGuard (experimental prototype)",
    description:
      "How FallGuard works: deterministic coverage, evidence, fusion, alert and notices, privacy with no image upload, FallGuard Edge hardware and experimental items — prototype with no clinical validation.",
  },
  "/benchmark": {
    title: "Synthetic benchmark — FallGuard (test mode)",
    description:
      "Reproducible benchmark with original SYNTHETIC scenarios, denominators and limitations — experimental prototype · test mode · not a medical device · does not prevent falls.",
  },
  "/manual": {
    title: "User manual — FallGuard (test mode)",
    description:
      "FallGuard visual manual: getting started, connecting devices, reading the dashboard, incidents, notices and common problems — experimental prototype · test mode · not a medical device · does not prevent falls.",
  },
  incident: {
    title: "Incident — FallGuard (test mode)",
    description:
      "Timeline of a test incident with evidence, rules and human actions — experimental prototype · test mode · not a medical device · does not prevent falls.",
  },
};

export function routeKey(path: string): string {
  const clean = path.replace(/\/+$/, "") || "/";
  if (clean === "/care" || clean === "/care/") return "/care";
  if (clean === "/demo") return "/demo";
  if (clean === "/monitor") return "/monitor";
  if (clean === "/benchmark") return "/benchmark";
  if (clean === "/technology") return "/technology";
  if (clean === "/manual") return "/manual";
  if (/^\/incidents\/[^/]+$/.test(clean)) return "incident";
  if (clean === "/") return "/";
  return "/";
}

export function metaFor(path: string, lang: Lang = "pt-BR"): RouteMeta {
  const key = routeKey(path);
  const dict = lang === "en" ? EN : PT;
  const entry = dict[key] ?? dict["/"];
  const canonicalPath = key === "incident" ? path.replace(/\/+$/, "") : key;
  return { title: entry.title, description: entry.description, path: canonicalPath };
}

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

/** URLs absolutas/relativas conforme a origem pública configurada em build. */
export function originUrls(path: string, origin: string): { canonical: string | null; image: string } {
  const o = normalizePublicOrigin(origin);
  if (!o) return { canonical: null, image: OG_IMAGE_PATH };
  return { canonical: o + path, image: o + OG_IMAGE_PATH };
}

function removeEl(selector: string) {
  document.head.querySelector(selector)?.remove();
}

/** Aplica os metadados da rota no documento (SPA). */
export function applyRouteMeta(path: string, lang: Lang = "pt-BR"): RouteMeta {
  if (typeof document === "undefined") return metaFor(path, lang);
  const meta = metaFor(path, lang);
  const configured = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) ?? "";
  const { canonical, image } = originUrls(meta.path, configured);
  document.title = meta.title;
  document.documentElement.lang = lang;
  upsertMeta("name", "description", meta.description);
  upsertMeta("name", "theme-color", THEME_COLOR);
  upsertMeta("property", "og:site_name", SITE_NAME);
  upsertMeta("property", "og:type", "website");
  upsertMeta("property", "og:title", meta.title);
  upsertMeta("property", "og:description", meta.description);
  upsertMeta("property", "og:image", image);
  upsertMeta("property", "og:image:alt", meta.description);
  upsertMeta("property", "og:locale", lang === "en" ? "en_US" : "pt_BR");
  upsertMeta("name", "twitter:card", "summary_large_image");
  upsertMeta("name", "twitter:title", meta.title);
  upsertMeta("name", "twitter:description", meta.description);
  upsertMeta("name", "twitter:image", image);
  upsertMeta("name", "twitter:image:alt", meta.description);
  if (canonical) {
    upsertMeta("property", "og:url", canonical);
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.setAttribute("rel", "canonical");
      document.head.appendChild(link);
    }
    link.setAttribute("href", canonical);
  } else {
    // Sem VITE_PUBLIC_ORIGIN: omite canonical e og:url (nenhuma URL absoluta inventada).
    removeEl('link[rel="canonical"]');
    removeEl('meta[property="og:url"]');
  }
  return meta;
}
