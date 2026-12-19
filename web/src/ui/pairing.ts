/**
 * Pareamento celular ↔ painel (modo avaliação, v1.2).
 *
 * Segurança: a sessão vai no FRAGMENTO da URL (`/capture.html#pair=...` ou
 * `/spike.html#pair=...` para a câmera ambiente). O fragmento não é
 * enviado ao servidor, não entra em Referer e é lido e apagado pelo front com
 * history.replaceState antes de qualquer envio. O token fica só em memória na página de
 * captura (não vai para localStorage/sessionStorage). Limites: o QR/link fica visível na
 * tela do cuidador (quem fotografar pode parear enquanto a sessão valer) e o token existiu
 * na barra de endereço até o replaceState; por isso a sessão continua efêmera (validade definida
 * pelo servidor em `expires_at`, exibida no chip do cuidador e no modal Sensor).
 */
export interface PairingPayload {
  v: 1;
  session_id: string;
  subject_ref: string;
  token: string;
  device_id: string;
  body_position: string;
}

const ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const TOKEN_RE = /^[A-Za-z0-9._-]{8,200}$/;
const POSITIONS = ["POCKET", "HAND", "UNKNOWN", "TRUNK", "CHEST", "WAIST", "WRIST", "FULL_BODY"];

function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(value: string): string | null {
  try {
    const pad = value.length % 4 === 0 ? "" : "=".repeat(4 - (value.length % 4));
    const bin = atob(value.replace(/-/g, "+").replace(/_/g, "/") + pad);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function encodePairing(p: Omit<PairingPayload, "v">): string {
  return b64urlEncode(JSON.stringify({ v: 1, ...p }));
}

export function decodePairing(encoded: string): PairingPayload | null {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  const raw = b64urlDecode(encoded);
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as Partial<PairingPayload>;
    if (obj.v !== 1) return null;
    if (typeof obj.session_id !== "string" || !ID_RE.test(obj.session_id)) return null;
    if (typeof obj.subject_ref !== "string" || !ID_RE.test(obj.subject_ref)) return null;
    if (typeof obj.token !== "string" || !TOKEN_RE.test(obj.token)) return null;
    if (typeof obj.device_id !== "string" || obj.device_id.length < 1 || obj.device_id.length > 80) return null;
    if (typeof obj.body_position !== "string" || !POSITIONS.includes(obj.body_position)) return null;
    return {
      v: 1,
      session_id: obj.session_id,
      subject_ref: obj.subject_ref,
      token: obj.token,
      device_id: obj.device_id,
      body_position: obj.body_position,
    };
  } catch {
    return null;
  }
}

/** Monta o link de pareamento (fragmento com a sessão; nunca query string). */
export function buildPairingLink(origin: string, p: Omit<PairingPayload, "v">, path = "/capture.html"): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}${path}#pair=${encodePairing(p)}`;
}

/** v1.2 rc17: mesmo QR/link do SensorModal, apontando para a câmera ambiente (/spike.html). */
export function buildCameraPairingLink(origin: string, p: Omit<PairingPayload, "v">): string {
  return buildPairingLink(origin, p, "/spike.html");
}

/** Lê `#pair=` da URL e apaga o fragmento imediatamente (history.replaceState). */
export function consumePairingFromLocation(win: Pick<Window, "location" | "history"> = window): PairingPayload | null {
  const hash = win.location.hash || "";
  if (!hash.startsWith("#pair=")) return null;
  const payload = decodePairing(hash.slice("#pair=".length));
  win.history.replaceState(null, "", win.location.pathname + win.location.search);
  return payload;
}
