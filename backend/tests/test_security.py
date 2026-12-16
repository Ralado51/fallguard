"""Revisão de segurança da superfície pública: payload, validação, CORS, logs e tokens."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from .test_api import auth, evidence, new_session


def test_oversized_chunked_body_without_content_length_is_rejected(client: TestClient):
    # Sem Content-Length (stream/chunked): o limite precisa valer mesmo sem cabeçalho.
    r = client.post(
        "/v1/evidence",
        content=iter([b"x" * 9000, b"x" * 9000]),
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 413, r.text
    assert r.json()["detail"] == "payload muito grande"


def test_body_at_limit_is_still_processed(client: TestClient):
    s = new_session(client)
    raw = json.dumps(evidence(s, "evt-limit-ok")).encode()
    assert len(raw) < 16 * 1024
    r = client.post("/v1/evidence", content=raw, headers={**auth(s), "Content-Type": "application/json"})
    assert r.status_code == 201, r.text


def test_non_finite_feature_numbers_are_rejected(client: TestClient):
    s = new_session(client)
    # JSON não-padrão com NaN/Infinity não pode contornar as regras de limiar.
    for bad in ("NaN", "Infinity", "-Infinity"):
        raw = json.dumps(evidence(s, f"evt-nan-{bad}", features={**evidence(s)["features"], "magnitude_peak_ms2": 0})).replace(
            '"magnitude_peak_ms2": 0', f'"magnitude_peak_ms2": {bad}'
        )
        r = client.post("/v1/evidence", content=raw, headers={**auth(s), "Content-Type": "application/json"})
        assert r.status_code == 422, (bad, r.status_code, r.text)


def test_empty_or_control_strings_are_rejected(client: TestClient):
    s = new_session(client)
    for field in ("source_id", "detector_version", "provenance_ref"):
        ev = evidence(s, f"evt-empty-{field}")
        ev[field] = ""
        assert client.post("/v1/evidence", json=ev, headers=auth(s)).status_code == 422, field
    ev = evidence(s, "evt-ctrl-key")
    ev["features"] = {**ev["features"], "bad\nkey": 1}
    assert client.post("/v1/evidence", json=ev, headers=auth(s)).status_code == 422
    hb = {
        "schema_version": "1.0",
        "modality": "VISION",
        "input_mode": "LIVE",
        "source_id": "",
        "stream_id": "s1",
        "sent_at": "2026-12-16T12:00:00Z",
        "sequence": 1,
        "active": True,
        "quality": {"state": "VALID", "reasons": []},
    }
    assert client.post("/v1/coverage/heartbeat", json=hb, headers=auth(s)).status_code == 422
