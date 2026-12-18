/** Botão "Sensor" + modal de pareamento celular (modo avaliação v1.2). */
import { useEffect, useMemo, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import type { DemoSession } from "../api";
import { useI18n } from "../i18n/useI18n";
import { buildPairingLink } from "./pairing";
import { normalizePublicOrigin } from "./publicOrigin";

export function SensorModal({ session }: { session: DemoSession }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const link = useMemo(() => {
    const configured = normalizePublicOrigin(import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined);
    const origin = configured || (typeof location !== "undefined" ? location.origin : "");
    return buildPairingLink(origin, {
      session_id: session.session_id,
      subject_ref: session.subject_ref,
      token: session.token,
      device_id: "web-capture-phone",
      body_position: "POCKET",
    });
  }, [session]);
  const qrSvg = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(link);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [link]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        openerRef.current?.focus();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, a[href], input, summary, [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => {
    setOpen(false);
    openerRef.current?.focus();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        className="fg-btn fg-btn-secondary"
        data-testid="sensor-modal-open"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t("sensor.button")}
      </button>
      {open && (
        <div
          className="fg-modal-backdrop"
          data-testid="sensor-modal"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sensor-modal-title"
            className="fg-modal fg-section-card"
            data-testid="sensor-modal-dialog"
          >
            <h2 id="sensor-modal-title" className="fg-card-title">{t("sensor.modal.title")}</h2>
            <p>{t("sensor.modal.steps")}</p>
            <div
              data-testid="sensor-modal-qr"
              role="img"
              aria-label={t("sensor.modal.qr_aria")}
              style={{ width: 220, maxWidth: "100%", background: "#fff", padding: 8, borderRadius: 8 }}
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <p style={{ fontSize: 13, overflowWrap: "anywhere" }}>
              {t("sensor.modal.copy")}:{" "}
              <a href={link} data-testid="sensor-modal-link" rel="noopener noreferrer">{link}</a>
            </p>
            <div className="fg-demo-actions">
              <button type="button" className="fg-btn fg-btn-secondary" data-testid="sensor-modal-copy" onClick={() => void copy()}>
                {copied ? t("sensor.modal.copied") : t("sensor.modal.copy")}
              </button>
              <button ref={closeRef} type="button" className="fg-btn fg-btn-primary" data-testid="sensor-modal-close" onClick={close}>
                {t("sensor.modal.close")}
              </button>
            </div>
            <p className="fg-muted" style={{ fontSize: 12 }}>{t("sensor.modal.notice")}</p>
          </div>
        </div>
      )}
    </>
  );
}
