import { describe, expect, it } from "vitest";
import { buildCameraPairingLink, buildPairingLink, consumePairingFromLocation, decodePairing, encodePairing } from "./pairing";

const payload = {
  session_id: "session-abc123",
  subject_ref: "subject-demo-1",
  token: "tok_abcdefghijklmnopqrstuvwxyz0123456789",
  device_id: "web-capture-phone",
  body_position: "POCKET",
};

describe("pareamento celular (fragmento)", () => {
  it("codifica e decodifica a sessão e mantém o token só no fragmento", () => {
    const link = buildPairingLink("https://demo.example.org/", payload);
    expect(link.startsWith("https://demo.example.org/capture.html#pair=")).toBe(true);
    expect(link).not.toContain("?");
    const encoded = link.split("#pair=")[1];
    expect(decodePairing(encoded)).toEqual({ v: 1, ...payload });
  });

  it("rejeita payload inválido ou adulterado", () => {
    expect(decodePairing("nao-base64!!")).toBeNull();
    expect(decodePairing(encodePairing({ ...payload, token: "curto" }))).toBeNull();
    expect(decodePairing(encodePairing({ ...payload, session_id: "com espaço" }))).toBeNull();
  });

  it("consome o fragmento e apaga a URL imediatamente", () => {
    const link = buildPairingLink("https://demo.example.org", payload);
    const encoded = link.split("#pair=")[1];
    const win = {
      location: { hash: `#pair=${encoded}`, pathname: "/capture.html", search: "" },
      history: { replaceState: (_s: unknown, _t: string, url: string) => { replaced = url; } },
    };
    let replaced = "";
    const got = consumePairingFromLocation(win as unknown as Pick<Window, "location" | "history">);
    expect(got).toEqual({ v: 1, ...payload });
    expect(replaced).toBe("/capture.html");
  });
});

describe("link da câmera ambiente (rc17)", () => {
  it("usa o mesmo payload no fragmento, apontando para /spike.html", () => {
    const link = buildCameraPairingLink("https://demo.example.org", {
      session_id: "session-abc",
      subject_ref: "subject-demo-1",
      token: "token-12345678",
      device_id: "camera-ambiente",
      body_position: "FULL_BODY",
    });
    expect(link.startsWith("https://demo.example.org/spike.html#pair=")).toBe(true);
    expect(link).not.toContain("?");
    const decoded = decodePairing(link.split("#pair=")[1]!);
    expect(decoded?.body_position).toBe("FULL_BODY");
    expect(decoded?.device_id).toBe("camera-ambiente");
  });
});
