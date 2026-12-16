/** Rótulo de modo de entrada (PRD §8.3/§10): LIVE, REPLAY ou SYNTHETIC, com cor e texto distintos. */
const ICON = { LIVE: "●", REPLAY: "↻", SYNTHETIC: "◆" } as const;

export function InputModeBadge({ mode, verified }: { mode: "LIVE" | "REPLAY" | "SYNTHETIC"; verified?: boolean }) {
  return (
    <span className={`fg-mode-badge fg-mode-${mode}`} data-testid="input-mode-badge">
      {ICON[mode]} {mode}
      {verified === false ? " (fonte não verificada)" : ""}
    </span>
  );
}
