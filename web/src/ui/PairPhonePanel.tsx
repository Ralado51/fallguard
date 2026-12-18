/** Parear celular (modo avaliação v1.2): QR/link que abre /capture.html já preenchida. */
import { useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import type { DemoSession } from "../api";
import { useI18n } from "../i18n/useI18n";
import { buildPairingLink } from "./pairing";
import { normalizePublicOrigin } from "./publicOrigin";

export function PairPhonePanel({ session }: { session: DemoSession }) {
  const { t } = useI18n();
  const initialOpen = typeof location !== "undefined" && location.hash === "#parear";
  const [open, setOpen] = useState(initialOpen);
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

  return (
    <section className="fg-section-card" data-testid="pair-phone" aria-label={t("pairing.title")}>
      <button
        type="button"
        className={open ? "fg-btn fg-btn-secondary" : "fg-btn fg-btn-primary"}
        data-testid="pair-phone-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? t("pairing.close") : t("pairing.open")}
      </button>
      {open && (
        <div style={{ marginTop: 12 }} data-testid="pair-phone-panel">
          <h2 className="fg-card-title">{t("pairing.title")}</h2>
          <p>{t("pairing.how")}</p>
          <div
            data-testid="pair-phone-qr"
            role="img"
            aria-label={t("pairing.qr.aria")}
            style={{ width: 220, maxWidth: "100%", background: "#fff", padding: 8, borderRadius: 8 }}
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <p style={{ fontSize: 13, overflowWrap: "anywhere" }}>
            {t("pairing.link")}:{" "}
            <a href={link} data-testid="pair-phone-link" rel="noopener noreferrer">
              {link}
            </a>
          </p>
          <p className="fg-muted" style={{ fontSize: 12 }}>{t("pairing.limit")}</p>
        </div>
      )}
    </section>
  );
}
