/** Cabeçalho de marca (logo SVG original, sem terceiros). */
export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="fg-brand">
      <img src="/logo.svg" alt="FallGuard — escudo com linha de pulso" width={40} height={40} />
      <div>
        <div className="fg-brand-name">FallGuard</div>
        <div className="fg-brand-sub">{subtitle ?? "Protótipo experimental · sem validação clínica"}</div>
      </div>
    </div>
  );
}
