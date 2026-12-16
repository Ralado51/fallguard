/**
 * Ilustração SVG ORIGINAL de um esqueleto de pose (landmarks + conexões), sem pessoas
 * reais, fotos ou logotipos de terceiros. Decorativa: fica dentro de aria-hidden no hero.
 */
export function PoseSkeleton() {
  const joints: [number, number, string][] = [
    [150, 46, "head"],
    [150, 78, "neck"],
    [104, 96, "shoulder-l"],
    [196, 96, "shoulder-r"],
    [80, 168, "elbow-l"],
    [216, 152, "elbow-r"],
    [70, 236, "wrist-l"],
    [232, 214, "wrist-r"],
    [126, 184, "hip-l"],
    [176, 184, "hip-r"],
    [112, 268, "knee-l"],
    [190, 262, "knee-r"],
    [100, 344, "ankle-l"],
    [196, 332, "ankle-r"],
  ];
  const bones: [string, string][] = [
    ["head", "neck"],
    ["neck", "shoulder-l"],
    ["neck", "shoulder-r"],
    ["shoulder-l", "elbow-l"],
    ["elbow-l", "wrist-l"],
    ["shoulder-r", "elbow-r"],
    ["elbow-r", "wrist-r"],
    ["shoulder-l", "hip-l"],
    ["shoulder-r", "hip-r"],
    ["neck", "hip-l"],
    ["neck", "hip-r"],
    ["hip-l", "hip-r"],
    ["hip-l", "knee-l"],
    ["knee-l", "ankle-l"],
    ["hip-r", "knee-r"],
    ["knee-r", "ankle-r"],
  ];
  const pos = Object.fromEntries(joints.map(([x, y, id]) => [id, [x, y] as const]));
  return (
    <svg className="fg-pose" viewBox="0 0 300 400" role="presentation" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="fg-pose-line" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--fg-hero-accent)" stopOpacity="0.95" />
          <stop offset="100%" stopColor="var(--fg-hero-accent)" stopOpacity="0.35" />
        </linearGradient>
        <radialGradient id="fg-pose-glow" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="var(--fg-hero-accent)" stopOpacity="0.22" />
          <stop offset="100%" stopColor="var(--fg-hero-accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="150" cy="190" r="160" fill="url(#fg-pose-glow)" />
      <circle cx="150" cy="46" r="20" fill="none" stroke="url(#fg-pose-line)" strokeWidth="4" />
      {bones.map(([a, b]) => (
        <line
          key={`${a}-${b}`}
          x1={pos[a][0]}
          y1={pos[a][1]}
          x2={pos[b][0]}
          y2={pos[b][1]}
          stroke="url(#fg-pose-line)"
          strokeWidth="4"
          strokeLinecap="round"
        />
      ))}
      {joints.map(([x, y, id], i) => (
        <circle key={id} cx={x} cy={y} r={id === "head" ? 0 : 5.5} fill="var(--fg-hero-accent)" className="fg-pose-joint" style={{ animationDelay: `${(i % 6) * 0.25}s` }} />
      ))}
    </svg>
  );
}
