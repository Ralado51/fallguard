/** Rodapé consistente: aviso em texto + links para o repositório público (sem caminhos internos). */
import { useI18n } from "../i18n/useI18n";

const REPO = "https://github.com/Ralado51/fallguard";
const V12_UX = import.meta.env.VITE_V12_UX === "1";

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="fg-footer">
      <p>{t("footer.warning")}</p>
      <p className="fg-footer-meta">
        {t("footer.workname")} ·{" "}
        <a className="fg-link" href={`${REPO}/blob/main/docs/LIMITATIONS.md`} rel="noopener noreferrer">
          {t("footer.limitations")}
        </a>{" "}
        ·{" "}
        <a className="fg-link" href={`${REPO}/blob/main/README.md`} rel="noopener noreferrer">
          {t("footer.readme")}
        </a>{" "}
        ·{" "}
        <a className="fg-link" href={REPO} rel="noopener noreferrer">
          {t("footer.repo")}
        </a>
        {V12_UX && (
          <>
            {" "}·{" "}
            <a className="fg-link" href="/manual" data-testid="site-footer-manual">
              {t("footer.manual")}
            </a>
          </>
        )}
      </p>
    </footer>
  );
}
