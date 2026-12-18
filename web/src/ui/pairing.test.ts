import { describe, expect, it } from "vitest";
import { buildPairingLink, consumePairingFromLocation, decodePairing, encodePairing } from "./pairing";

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
