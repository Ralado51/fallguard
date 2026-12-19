/** rc26: bloco "Diferencial" (4 pontos), reaproveitando o layout de cartões da seção de camadas. */
import { useI18n } from "../../i18n/useI18n";

function LayerIcon({ n }: { n: number }) {
  const common = { width: 30, height: 30, viewBox: "0 0 32 32", fill: "none", "aria-hidden": true as const };
  if (n === 1) {
    return (
      <svg {...common}><rect x="9" y="3" width="14" height="26" rx="3" stroke="currentColor" strokeWidth="2" /><circle cx="16" cy="24" r="1.4" fill="currentColor" /><path d="M13 7h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
    );
  }
  if (n === 2) {
    return (
      <svg {...common}><circle cx="16" cy="16" r="3" fill="currentColor" /><circle cx="6" cy="7" r="2.4" stroke="currentColor" strokeWidth="2" /><circle cx="26" cy="7" r="2.4" stroke="currentColor" strokeWidth="2" /><circle cx="6" cy="25" r="2.4" stroke="currentColor" strokeWidth="2" /><circle cx="26" cy="25" r="2.4" stroke="currentColor" strokeWidth="2" /><path d="M8 8.6l5.4 5M24 8.6l-5.4 5M8 23.4l5.4-5M24 23.4l-5.4-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
    );
  }
  if (n === 3) {
    return (
      <svg {...common}><path d="M13 5a5 5 0 0 0-5 5 4 4 0 0 0-2 7.4A4.5 4.5 0 0 0 10 26h7V5h-4z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M19 10h5M19 16h7M19 22h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
    );
  }
  return (
    <svg {...common}><circle cx="11" cy="11" r="4" stroke="currentColor" strokeWidth="2" /><circle cx="22" cy="13" r="3.4" stroke="currentColor" strokeWidth="2" /><path d="M4 26c0-4 3.2-7 7-7s7 3 7 7M17 26c0-3 2.4-5.4 5.4-5.4S28 23 28 26" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
  );
}

export function LayersSection() {
  const { t } = useI18n();
  const items = [1, 2, 3, 4];
  return (
    <section id="camadas" aria-labelledby="landing-layers-title" className="bg-paper px-4 py-24 md:px-10 lg:px-16 lg:py-[120px]" data-testid="landing-layers">
      <div className="mx-auto flex max-w-[1312px] flex-col items-center gap-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.layers.eyebrow")}</span>
          <h2 id="landing-layers-title" className="max-w-[900px] text-[40px] leading-[44px] font-bold tracking-[-0.04em] text-ink md:text-[56px] md:leading-[58px]">
            {t("landing.layers.title")}
          </h2>
          <p className="max-w-[820px] text-[19px] leading-[29px] text-ink-muted">{t("landing.layers.sub")}</p>
        </div>
        <ol className="flex w-full max-w-[860px] flex-col items-stretch gap-0">
          {items.map((n, i) => (
            <li key={n} className="flex flex-col items-stretch">
              <div data-testid={`landing-layer-${n}`} className="rounded-3xl border border-rule bg-white p-5 shadow-[0_12px_40px_rgba(5,43,46,0.08)] md:p-7">
                <div className="flex flex-wrap items-start gap-4">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary-strong">
                    <LayerIcon n={n} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] leading-4 font-semibold tracking-[0.08em] text-primary-strong uppercase">{t("landing.layers.layer", { n })}</p>
                    <h3 className="mt-1 text-[22px] leading-7 font-bold tracking-[-0.02em] text-ink md:text-[26px] md:leading-8">{t(`landing.layers.${n}.name`)}</h3>
                    <p className="mt-1 text-[15px] leading-[22px] text-ink-muted">{t(`landing.layers.${n}.desc`)}</p>
                  </div>
                </div>
              </div>
              {i < items.length - 1 && (
                <span className="flex justify-center py-2 text-primary-strong" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 3v16M6 13l6 6 6-6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
