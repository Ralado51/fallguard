import { useI18n } from "../../i18n/useI18n";

/** rc31: cartões estáticos (sem animação) — a inteligência por trás do cuidado. */
export function TechIntelligence() {
  const { t } = useI18n();
  const cards = [1, 2, 3, 4, 5] as const;
  return (
    <section id="inteligencia" className="bg-white px-4 py-24 md:px-10 lg:px-16 lg:py-[120px]" data-testid="landing-intel">
      <div className="mx-auto max-w-[1312px]">
        <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.intel.eyebrow")}</span>
        <h2 className="mt-4 max-w-[900px] text-[40px] leading-[44px] font-bold tracking-[-0.04em] text-ink md:text-[56px] md:leading-[58px]">
          {t("landing.intel.heading")}
        </h2>
        <p className="mt-4 max-w-[820px] text-[19px] leading-[29px] text-ink-muted">{t("landing.intel.sub")}</p>
        <ul className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          {cards.map((n) => (
            <li key={n} className="flex flex-col gap-2 rounded-2xl border border-rule bg-paper p-5" data-testid={`landing-intel-card-${n}`}>
              <h3 className="text-[18px] leading-6 font-semibold text-ink">{t(`landing.intel.${n}.name`)}</h3>
              <p className="text-[15px] leading-[22px] text-ink-muted">{t(`landing.intel.${n}.desc`)}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8">
          <a
            href="/technology#decisao"
            data-testid="landing-intel-cta"
            className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3.5 text-[16px] leading-[22px] font-medium text-white transition-transform duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98]"
          >
            {t("landing.intel.cta")}
          </a>
        </div>
      </div>
    </section>
  );
}
