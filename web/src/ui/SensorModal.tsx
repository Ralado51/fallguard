/** Botão "Sensor" + modal de pareamento celular (modo avaliação v1.2). */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import qrcode from "qrcode-generator";
import type { DemoSession } from "../api";
import { useI18n } from "../i18n/useI18n";
import { buildCameraPairingLink, buildPairingLink } from "./pairing";
import { normalizePublicOrigin } from "./publicOrigin";
import { formatValidUntil } from "./sessionValidity";

const V12_UX = import.meta.env.VITE_V12_UX === "1";

export function SensorModal({
  session,
  label,
  content,
  dotColor,
  devices,
  testId = "sensor-modal-open",
  buttonClassName = "fg-btn fg-btn-secondary",
}: {
  session: DemoSession;
  label?: ReactNode;
  content?: ReactNode;
  dotColor?: string;
  devices?: Array<{ name: string; state: string }>;
  testId?: string;
  buttonClassName?: string;
}) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedCamera, setCopiedCamera] = useState(false);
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
  const cameraLink = useMemo(() => {
    const configured = normalizePublicOrigin(import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined);
    const origin = configured || (typeof location !== "undefined" ? location.origin : "");
    return buildCameraPairingLink(origin, {
      session_id: session.session_id,
      subject_ref: session.subject_ref,
      token: session.token,
      device_id: "camera-ambiente",
      body_position: "FULL_BODY",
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
  const copyCamera = async () => {
    try {
      await navigator.clipboard.writeText(cameraLink);
      setCopiedCamera(true);
    } catch {
      setCopiedCamera(false);
    }
  };

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        className={buttonClassName}
        data-testid={testId}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {content ?? (
          <>
            {label ?? t("sensor.button")}
            {dotColor && <span aria-hidden="true" className="ml-1 inline-block size-2 rounded-full" style={{ background: dotColor }} />}
          </>
        )}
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
            {devices && devices.length > 0 && (
              <ul className="fg-plain-list" data-testid="sensor-modal-devices" style={{ marginBottom: 8 }}>
                {devices.map((d) => (
                  <li key={d.name}>{d.name}: <strong>{d.state}</strong></li>
                ))}
              </ul>
            )}
            <ol className="fg-plain-list" data-testid="sensor-modal-steps">
              <li>{t("sensor.modal.step1")}</li>
              <li>{t("sensor.modal.step2")}</li>
              <li>{t("sensor.modal.step3")}</li>
            </ol>
            {V12_UX && (
              <p style={{ margin: "4px 0 8px" }}>
                <a className="underline underline-offset-4" href="/manual" data-testid="sensor-modal-manual-link">
                  {t("sensor.modal.manual")}
                </a>
              </p>
            )}
            <div
              data-testid="sensor-modal-qr"
              role="img"
              aria-label={t("sensor.modal.qr_aria")}
              style={{ width: 220, maxWidth: "100%", background: "#fff", padding: 8, borderRadius: 8 }}
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <div className="fg-demo-actions">
              <button type="button" className="fg-btn fg-btn-primary" data-testid="sensor-modal-copy" onClick={() => void copy()}>
                {copied ? t("sensor.modal.copied") : t("sensor.modal.copy")}
              </button>
              <button ref={closeRef} type="button" className="fg-btn fg-btn-secondary" data-testid="sensor-modal-close" onClick={close}>
                {t("sensor.modal.close")}
              </button>
            </div>
            <div data-testid="sensor-modal-camera" style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--fg-rule)" }}>
              <p style={{ fontWeight: 600, margin: "0 0 4px" }}>{t("sensor.modal.camera_title")}</p>
              <p className="fg-muted" style={{ fontSize: 12, margin: "0 0 6px" }}>{t("sensor.modal.camera_hint")}</p>
              <button type="button" className="fg-btn fg-btn-secondary" data-testid="sensor-modal-camera-copy" onClick={() => void copyCamera()}>
                {copiedCamera ? t("sensor.modal.copied") : t("sensor.modal.camera_copy")}
              </button>
            </div>
            <p className="fg-muted" data-testid="sensor-modal-valid-until" style={{ fontSize: 12 }}>
              {t("sensor.modal.valid_until", { when: formatValidUntil(session.expires_at, lang) })}
            </p>
            <p className="fg-muted" style={{ fontSize: 12 }}>{t("sensor.modal.notice")}</p>
          </div>
        </div>
      )}
    </>
  );
}
