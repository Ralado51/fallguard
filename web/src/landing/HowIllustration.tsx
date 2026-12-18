/** Ilustrações SVG próprias de cada passo de "Como funciona" (sem pessoa real). */
import { useI18n } from "../i18n/useI18n";

export function HowIllustration({ step }: { step: number }) {
  const { t } = useI18n();
  const common = { width: 260, height: 180, viewBox: "0 0 260 180", role: "img" as const };
  if (step === 0) {
    return (
      <svg {...common} aria-label={t("landing.how.illu.1")} data-testid="how-illu-1">
        <rect width="260" height="180" rx="12" fill="#eaf4f8" />
        <circle cx="100" cy="46" r="16" fill="#17548a" />
        <path d="M100 64 L100 110 M100 78 L74 96 M100 78 L126 96 M100 110 L82 148 M100 110 L118 148" stroke="#17548a" strokeWidth="7" strokeLinecap="round" fill="none" />
        <circle cx="126" cy="96" r="9" fill="#5ed2be" stroke="#0c2c44" strokeWidth="2" />
        <text x="150" y="150" fontSize="12" fill="#0c2c44">● sensor</text>
      </svg>
    );
  }
  if (step === 1) {
    return (
      <svg {...common} aria-label={t("landing.how.illu.2")} data-testid="how-illu-2">
        <rect width="260" height="180" rx="12" fill="#fff4f2" />
        <g transform="rotate(38 110 95)">
          <circle cx="110" cy="42" r="15" fill="#a33" />
          <path d="M110 60 L110 108 M110 74 L86 92 M110 74 L134 92 M110 108 L90 146 M110 108 L130 146" stroke="#a33" strokeWidth="7" strokeLinecap="round" fill="none" />
        </g>
        <path d="M186 40 L206 76 L166 76 Z" fill="#f2b8ad" stroke="#a33" strokeWidth="3" />
        <text x="186" y="70" textAnchor="middle" fontSize="16" fontWeight="700" fill="#7a1f1f">!</text>
        <text x="150" y="160" fontSize="12" fill="#7a1f1f">{t("landing.how.illu.2")}</text>
      </svg>
    );
  }
  if (step === 2) {
    return (
      <svg {...common} aria-label={t("landing.how.illu.3")} data-testid="how-illu-3">
        <rect width="260" height="180" rx="12" fill="#eaf4f8" />
        <text x="20" y="30" fontSize="12" fill="#0c2c44">{t("landing.how.3.title")}</text>
        <rect x="20" y="48" width="70" height="34" rx="6" fill="#d7efe9" stroke="#1b7f72" strokeWidth="2" />
        <text x="55" y="70" textAnchor="middle" fontSize="11" fill="#0c2c44">ok</text>
        <rect x="98" y="48" width="70" height="34" rx="6" fill="#fff" stroke="#8a6d1f" strokeWidth="2" strokeDasharray="6 4" />
        <text x="133" y="70" textAnchor="middle" fontSize="11" fill="#5c4a12">—</text>
        <rect x="176" y="48" width="64" height="34" rx="6" fill="#fde8e4" stroke="#a33" strokeWidth="2" />
        <text x="208" y="70" textAnchor="middle" fontSize="11" fill="#7a1f1f">sem sinal</text>
        <path d="M98 100 L98 120 L162 120 L162 100" fill="none" stroke="#a33" strokeWidth="3" strokeDasharray="5 4" />
        <text x="20" y="150" fontSize="12" fill="#0c2c44">{t("landing.how.illu.3")}</text>
      </svg>
    );
  }
  return (
    <svg {...common} aria-label={t("landing.how.illu.4")} data-testid="how-illu-4">
      <rect width="260" height="180" rx="12" fill="#f2fbf8" />
      <rect x="16" y="36" width="64" height="40" rx="8" fill="#fff" stroke="#17548a" strokeWidth="2" />
      <text x="48" y="61" textAnchor="middle" fontSize="11" fill="#0c2c44">recebido</text>
      <path d="M84 56 L98 56" stroke="#17548a" strokeWidth="3" markerEnd="url(#a)" />
      <rect x="100" y="36" width="70" height="40" rx="8" fill="#fff" stroke="#8a6d1f" strokeWidth="2" />
      <text x="135" y="61" textAnchor="middle" fontSize="11" fill="#0c2c44">reconhecido</text>
      <path d="M174 56 L188 56" stroke="#17548a" strokeWidth="3" markerEnd="url(#a)" />
      <rect x="190" y="36" width="56" height="40" rx="8" fill="#d7efe9" stroke="#1b7f72" strokeWidth="2" />
      <text x="218" y="61" textAnchor="middle" fontSize="11" fill="#0c2c44">resolvido</text>
      <text x="16" y="120" fontSize="12" fill="#0c2c44">{t("landing.how.illu.4")}</text>
      <defs>
        <marker id="a" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
          <path d="M0 0L8 4L0 8z" fill="#17548a" />
        </marker>
      </defs>
    </svg>
  );
}
