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


def test_cors_is_not_open(client: TestClient):
    # API é same-origin (proxy /v1); nenhum cabeçalho CORS permissivo deve ser emitido.
    r = client.get("/healthz", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in {k.lower() for k in r.headers}
    r = client.post("/v1/demo/sessions", headers={"Origin": "https://evil.example"})
    assert r.status_code == 201
    assert "access-control-allow-origin" not in {k.lower() for k in r.headers}
    pre = client.options(
        "/v1/evidence",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in {k.lower() for k in pre.headers}


def test_logs_do_not_contain_tokens(client: TestClient, caplog):
    import logging

    caplog.set_level(logging.DEBUG)
    s = new_session(client)
    r = client.post("/v1/evidence", json=evidence(s), headers=auth(s))
    assert r.status_code == 201
    inc_id = r.json()["incident_id"]
    assert client.post(f"/v1/incidents/{inc_id}/check-in", json={"response": "need_help"}, headers=auth(s)).status_code == 200
    logs = caplog.text
    assert s["token"] not in logs
    assert s["caregiver_token"] not in logs
    assert "Bearer" not in logs


def test_expired_session_tokens_are_rejected(client: TestClient, db):
    s = new_session(client)
    db.execute("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE session_id = %s", (s["session_id"],))
    assert client.get("/v1/incidents", headers=auth(s)).status_code == 401
    assert client.get("/v1/incidents", headers={"Authorization": f"Bearer {s['caregiver_token']}"}).status_code == 401


def test_deploy_headers_and_isolation_config_are_present():
    from pathlib import Path

    root = Path(__file__).resolve().parents[2]
    nginx = (root / "deploy/nginx.conf").read_text()
    caddy = (root / "deploy/Caddyfile").read_text()
    for cfg in (nginx, caddy):
        assert "wasm-unsafe-eval" in cfg  # MediaPipe/WASM
        assert "worker-src 'self' blob:" in cfg
        assert "media-src 'self' blob:" in cfg
        assert "connect-src 'self'" in cfg
        assert "camera=(self)" in cfg
        assert "nosniff" in cfg
        assert "proxy_buffering off" in cfg or "flush_interval -1" in cfg
    compose_lines = [
        line for line in (root / "deploy/docker-compose.traefik.yml").read_text().splitlines() if not line.strip().startswith("#")
    ]
    compose = "\n".join(compose_lines)
    assert "privileged" not in compose
    assert "docker.sock" not in compose
    assert "target: nginx" in compose
    assert "ports: !reset []" in compose
