/** Cabeçalho escuro-teal compartilhado: logo + navegação principal + seletor de idioma. */
import { useI18n } from "../i18n/useI18n";
import { Brand } from "./Brand";
import { LanguageSwitcher } from "./LanguageSwitcher";

const LINKS = [
  { href: "/", key: "nav.home" },
  { href: "/demo", key: "nav.demo" },
  { href: "/care", key: "nav.care" },
  { href: "/monitor", key: "nav.monitor" },
  { href: "/benchmark", key: "nav.benchmark" },
];

export function SiteHeader() {
  const { t } = useI18n();
  const path = location.pathname.replace(/\/$/, "") || "/";
  return (
    <header className="fg-site-header">
      <div className="fg-site-header-inner">
        <Brand tone="light" subtitle={t("brand.subtitle")} />
        <nav aria-label={t("nav.aria")}>
          <ul className="fg-nav">
            {LINKS.map((l) => {
              const active = l.href === "/" ? path === "/" : path === l.href || path.startsWith(`${l.href}/`);
              return (
                <li key={l.href}>
                  <a className="fg-nav-link" href={l.href} aria-current={active ? "page" : undefined}>
                    {t(l.key)}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        <LanguageSwitcher />
      </div>
    </header>
  );
}
