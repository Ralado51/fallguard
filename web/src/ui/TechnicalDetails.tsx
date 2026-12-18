/** Bloco recolhido de detalhes técnicos (fechado por padrão; teclado + aria-expanded). */
import { useId, useState, type ReactNode } from "react";
import { useI18n } from "../i18n/useI18n";

export function TechnicalDetails({
  children,
  testId = "tech-details",
}: {
  children: ReactNode;
  testId?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="fg-tech" data-testid={testId}>
      <button
        type="button"
        className="fg-tech-toggle"
        aria-expanded={open}
        aria-controls={id}
        data-testid={`${testId}-toggle`}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? t("tech.hide") : t("tech.show")}
      </button>
      <div id={id} hidden={!open} className="fg-tech-body" data-testid={`${testId}-body`}>
        {children}
      </div>
    </div>
  );
}
