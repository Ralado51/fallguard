/** rc35: ícones dos aparelhos no chip do cabeçalho (mesma linguagem de traço do site). */
import type { SensorChipDevice } from "./sensorsChip";

export function DeviceIcon({ kind }: { kind: SensorChipDevice["iconKind"] }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
  };
  if (kind === "phone") {
    return (
      <svg {...common} data-testid="sensors-icon-phone">
        <rect x="7" y="2.5" width="10" height="19" rx="2.2" />
        <path d="M10.5 18.5h3" />
      </svg>
    );
  }
  if (kind === "watch") {
    return (
      <svg {...common} data-testid="sensors-icon-watch">
        <rect x="7" y="6.5" width="10" height="11" rx="3" />
        <path d="M9 6.5 9.5 3h5l.5 3.5M9 17.5 9.5 21h5l.5-3.5M12 10v4M10 12h4" />
      </svg>
    );
  }
  if (kind === "board") {
    return (
      <svg {...common} data-testid="sensors-icon-board">
        <rect x="5" y="5" width="14" height="14" rx="2" />
        <rect x="9" y="9" width="6" height="6" rx="1" />
        <path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />
      </svg>
    );
  }
  if (kind === "camera") {
    return (
      <svg {...common} data-testid="sensors-icon-camera">
        <path d="M4 7.5h3l1.5-2h7L17 7.5h3a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18v-9A1.5 1.5 0 0 1 4 7.5Z" />
        <circle cx="12" cy="13" r="3.2" />
      </svg>
    );
  }
  return (
    <svg {...common} data-testid="sensors-icon-other">
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}
