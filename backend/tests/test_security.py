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
