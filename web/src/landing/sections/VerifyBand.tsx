import { useI18n } from "../../i18n/useI18n";

/** rc31: faixa "Construído para ser verificável" — números técnicos reais do protótipo. */
export function VerifyBand() {
  const { t } = useI18n();
  const items = [1, 2, 3, 4] as const;
  return (
    <section className="bg-ink px-4 py-20 md:px-10 lg:px-16 lg:py-[100px]" data-testid="landing-verify">
      <div className="mx-auto max-w-[1312px]">
        <h2 className="max-w-[900px] text-[36px] leading-[40px] font-bold tracking-[-0.03em] text-white md:text-[48px] md:leading-[52px]">
          {t("landing.verify.heading")}
        </h2>
        <ul className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((n) => (
            <li key={n} className="flex flex-col gap-1" data-testid={`landing-verify-item-${n}`}>
              <strong className="text-[44px] leading-[48px] font-bold tracking-[-0.03em] text-primary md:text-[56px] md:leading-[60px]">{t(`landing.verify.${n}.num`)}</strong>
              <span className="text-[15px] leading-[22px] text-white">{t(`landing.verify.${n}.label`)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-[13px] leading-5 text-primary-soft" data-testid="landing-verify-note">{t("landing.verify.note")}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <a href="/technology" data-testid="landing-verify-tech" className="rounded-full bg-primary px-5 py-3 text-[15px] leading-5 font-semibold text-ink transition-transform duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98]">
            {t("landing.verify.tech")}
          </a>
          <a href="https://github.com/Ralado51/fallguard" target="_blank" rel="noopener noreferrer" data-testid="landing-verify-github" className="rounded-full border border-primary-soft px-5 py-3 text-[15px] leading-5 font-medium text-white transition-transform duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98]">
            {t("landing.verify.github")}
          </a>
        </div>
      </div>
    </section>
  );
}
