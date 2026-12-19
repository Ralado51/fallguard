/** Formata `expires_at` da sessão (API) para exibição PT/EN na validade da sessão. */
export function formatValidUntil(expiresAt: string, lang: string): string {
  const d = new Date(expiresAt);
  if (Number.isNaN(d.getTime())) return expiresAt;
  return d.toLocaleString(lang === "en" ? "en-US" : "pt-BR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
