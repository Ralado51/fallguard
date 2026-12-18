/** Menu de testes rápidos do MODO AVALIAÇÃO (v1.2, atrás de VITE_V12_UX=1). */
import { useI18n } from "../i18n/useI18n";
import { InputModeBadge } from "./InputModeBadge";

export function QuickTests({
  onRunSynthetic,
  onPairPhone,
}: {
  onRunSynthetic?: () => void;
  onPairPhone: () => void;
}) {
  const { t } = useI18n();
  return (
    <section className="fg-section-card" aria-labelledby="quick-tests-title" data-testid="quick-tests">
      <h2 id="quick-tests-title" className="fg-card-title">{t("eval.quick.title")}</h2>
      <ul className="fg-scenario-grid" style={{ listStyle: "none", padding: 0 }}>
        <li data-testid="quick-test-synthetic">
          <div className="fg-scenario-card">
            <span className="fg-scenario-body">
              <strong className="fg-scenario-title">{t("eval.quick.synthetic.title")}</strong>{" "}
              <InputModeBadge mode="SYNTHETIC" />
              <span className="fg-scenario-text">{t("eval.quick.synthetic.what")}</span>
              <span className="fg-scenario-text"><em>{t("eval.quick.synthetic.expect")}</em></span>
              {onRunSynthetic ? (
                <button type="button" className="fg-btn fg-btn-primary" data-testid="quick-run-synthetic" onClick={onRunSynthetic}>
                  {t("eval.quick.run")}
                </button>
              ) : (
                <a className="fg-btn fg-btn-primary" href="/demo">{t("eval.quick.open")}</a>
              )}
            </span>
          </div>
        </li>
        <li data-testid="quick-test-camera">
          <a className="fg-scenario-card" href="/spike.html">
            <span className="fg-scenario-body">
              <strong className="fg-scenario-title">{t("eval.quick.camera.title")}</strong>{" "}
              <InputModeBadge mode="LIVE" />
              <span className="fg-scenario-text">{t("eval.quick.camera.what")}</span>
              <span className="fg-scenario-text"><em>{t("eval.quick.camera.expect")}</em></span>
            </span>
          </a>
        </li>
        <li data-testid="quick-test-phone">
          <div className="fg-scenario-card">
            <span className="fg-scenario-body">
              <strong className="fg-scenario-title">{t("eval.quick.phone.title")}</strong>{" "}
              <InputModeBadge mode="LIVE" />
              <span className="fg-scenario-text">{t("eval.quick.phone.what")}</span>
              <span className="fg-scenario-text"><em>{t("eval.quick.phone.expect")}</em></span>
              <button type="button" className="fg-btn fg-btn-secondary" data-testid="quick-pair-phone" onClick={onPairPhone}>
                {t("eval.quick.open")}
              </button>
            </span>
          </div>
        </li>
        <li data-testid="quick-test-motion">
          <a className="fg-scenario-card" href="/monitor">
            <span className="fg-scenario-body">
              <strong className="fg-scenario-title">{t("eval.quick.motion.title")}</strong>{" "}
              <InputModeBadge mode="REPLAY" /> <InputModeBadge mode="SYNTHETIC" />
              <span className="fg-scenario-text">{t("eval.quick.motion.what")}</span>
              <span className="fg-scenario-text"><em>{t("eval.quick.motion.expect")}</em></span>
            </span>
          </a>
        </li>
        <li data-testid="quick-test-benchmark">
          <a className="fg-scenario-card" href="/benchmark">
            <span className="fg-scenario-body">
              <strong className="fg-scenario-title">{t("eval.quick.benchmark.title")}</strong>{" "}
              <InputModeBadge mode="SYNTHETIC" />
              <span className="fg-scenario-text">{t("eval.quick.benchmark.what")}</span>
              <span className="fg-scenario-text"><em>{t("eval.quick.benchmark.expect")}</em></span>
            </span>
          </a>
        </li>
      </ul>
    </section>
  );
}
