/** Cabeçalho fixo: voltar, marca, navegação curta (4 itens + Mais), sessão atual e idioma. */
import { useState } from "react";
import { createIsolatedSession, loadSession } from "../api";
import { useI18n } from "../i18n/useI18n";
import { Brand } from "./Brand";
import { LanguageSwitcher } from "./LanguageSwitcher";

const LINKS = [
  { href: "/", key: "nav.home" },
  { href: "/demo", key: "nav.demo" },
  { href: "/care", key: "nav.care" },
  { href: "/monitor", key: "nav.monitor" },
];

export function SiteHeader() {
  const { t } = useI18n();
  const path = location.pathname.replace(/\/$/, "") || "/";
  const [session, setSession] = useState(() => loadSession());
  const [switching, setSwitching] = useState(false);
  const [busy, setBusy] = useState(false);
  const shortName = session
    ? (session.subject_ref.replace(/^subject-/, "").slice(0, 16) || session.session_id.slice(-8))
    : "";

  const goBack = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.assign("/");
  };
  const createNew = async () => {
    setBusy(true);
    try {
      const s = await createIsolatedSession();
      setSession(s);
      setSwitching(false);
      if (location.pathname !== "/care") window.location.assign("/care");
      else window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="fg-site-header" style={{ position: "sticky", top: 0, zIndex: 20 }}>
      <div className="fg-site-header-inner">
        <button type="button" className="fg-btn fg-btn-secondary" data-testid="nav-back" onClick={goBack}>
          ← {t("nav.back")}
        </button>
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
            <li>
              <details className="fg-nav-more">
                <summary className="fg-nav-link">{t("nav.more")}</summary>
                <a className="fg-nav-link" href="/benchmark" data-testid="nav-more-benchmark">
                  {t("nav.benchmark")}
                </a>
              </details>
            </li>
          </ul>
        </nav>
        <div className="fg-header-session" data-testid="header-session">
          {session && (
            <>
              <span style={{ fontSize: 12, color: "#d7eef5" }}>
                {t("nav.session.current", { name: shortName })}
              </span>
              <button
                type="button"
                className="fg-btn fg-btn-secondary"
                data-testid="switch-session"
                aria-expanded={switching}
                onClick={() => setSwitching((v) => !v)}
              >
                {t("nav.session.switch")}
              </button>
            </>
          )}
          {switching && (
            <div className="fg-section-card" data-testid="switch-session-panel" style={{ padding: 8 }}>
              <button type="button" className="fg-btn fg-btn-secondary" data-testid="switch-continue" onClick={() => setSwitching(false)}>
                {t("nav.session.continue")}
              </button>
              <button type="button" className="fg-btn fg-btn-primary" data-testid="switch-new" onClick={() => void createNew()} disabled={busy}>
                {t("nav.session.new")}
              </button>
            </div>
          )}
        </div>
        <LanguageSwitcher />
      </div>
    </header>
  );
}
