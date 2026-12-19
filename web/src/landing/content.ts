/** Conteúdo estruturado da landing v1.2 (usado pela página e pelos testes). */
export const LANDING_STEPS = [
  { title: "landing.how.1.title", text: "landing.how.1.text", illu: "landing.how.illu.1" },
  { title: "landing.how.2.title", text: "landing.how.2.text", illu: "landing.how.illu.2" },
  { title: "landing.how.3.title", text: "landing.how.3.text", illu: "landing.how.illu.3" },
  { title: "landing.how.4.title", text: "landing.how.4.text", illu: "landing.how.illu.4" },
] as const;

export const LANDING_CASES = [
  { title: "landing.cases.1.title", text: "landing.cases.1.text", modes: ["LIVE"] as const },
  { title: "landing.cases.2.title", text: "landing.cases.2.text", modes: ["LIVE"] as const },
  { title: "landing.cases.3.title", text: "landing.cases.3.text", modes: ["LIVE"] as const },
  { title: "landing.cases.4.title", text: "landing.cases.4.text", modes: ["SYNTHETIC"] as const },
  { title: "landing.cases.5.title", text: "landing.cases.5.text", modes: ["SYNTHETIC"] as const },
  { title: "landing.cases.6.title", text: "landing.cases.6.text", modes: ["SYNTHETIC"] as const },
] as const;

export const LANDING_FAQ = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
  q: `landing.faq.${n}.q`,
  a: `landing.faq.${n}.a`,
})) as ReadonlyArray<{ q: string; a: string }>;
