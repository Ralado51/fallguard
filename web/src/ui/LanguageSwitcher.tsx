/** Seletor visível de idioma: pt-BR (padrão) ou English. */
import { useI18n } from "../i18n/useI18n";
import type { Lang } from "../i18n/messages";

export function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n();
  return (
    <label className="fg-lang-switch">
      <span className="fg-lang-label">{t("lang.label")}:</span>
      <select
        data-testid="language-switcher"
        aria-label={t("lang.label")}
        value={lang}
        onChange={(e) => setLang(e.target.value as Lang)}
      >
        <option value="pt-BR">{t("lang.pt")}</option>
        <option value="en">{t("lang.en")}</option>
      </select>
    </label>
  );
}

