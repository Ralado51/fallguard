/** Cabeçalho de marca (logo SVG original, sem terceiros). `tone="light"` para fundos escuros. */
export function Brand({ subtitle, tone = "dark" }: { subtitle?: string; tone?: "dark" | "light" }) {
  return (
    <div className={`fg-brand${tone === "light" ? " fg-brand-light" : ""}`}>
      <img
        src={tone === "light" ? "/logo-light.svg" : "/logo.svg"}
        alt="FallGuard — escudo com linha de pulso"
        width={40}
        height={40}
      />
      <div>
        <div className="fg-brand-name">FallGuard</div>
        <div className="fg-brand-sub">{subtitle ?? "Protótipo experimental · sem validação clínica"}</div>
      </div>
    </div>
  );
}
