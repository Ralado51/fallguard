import { describe, expect, it } from "vitest";
import { parseSseChunk } from "./sse";

describe("parseSseChunk", () => {
  it("extrai eventos completos e guarda o resto parcial", () => {
    const { events, rest } = parseSseChunk('event: snapshot\ndata: {"incidents":[]}\n\nevent: heartbeat\ndata: {}\n\nevent: inc');
    expect(events).toEqual([
      { event: "snapshot", data: { incidents: [] } },
      { event: "heartbeat", data: {} },
    ]);
    expect(rest).toBe("event: inc");
  });

  it("reconstrói evento partido entre dois chunks", () => {
    const a = parseSseChunk('event: incident\ndata: {"incident_');
    expect(a.events).toEqual([]);
    const b = parseSseChunk(a.rest + 'id":"inc-1"}\n\n');
    expect(b.events).toEqual([{ event: "incident", data: { incident_id: "inc-1" } }]);
  });

  it("aceita CRLF, ignora comentários e bloco sem data", () => {
    const { events } = parseSseChunk(": ping\r\n\r\nevent: x\r\n\r\nevent: y\r\ndata: 1\r\n\r\n");
    expect(events).toEqual([{ event: "y", data: 1 }]);
  });

  it("data em várias linhas é unida por quebra de linha", () => {
    const { events } = parseSseChunk("data: a\ndata: b\n\n");
    expect(events).toEqual([{ event: "message", data: "a\nb" }]);
  });
});
