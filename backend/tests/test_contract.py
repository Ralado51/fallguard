"""Contrato cliente ↔ backend: a evidência gerada pelo detector do cliente
(contracts/vision-evidence.v1.json, escrita pelo Vitest a partir de
buildVisionEvidence) precisa ser aceita pelo backend real (formato + semântica).
Fixture SINTÉTICA de contrato; não é dado real."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

from .test_api import auth, client, new_session  # noqa: F401

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "vision-evidence.v1.json"


def test_client_generated_evidence_is_accepted_by_backend(client):  # noqa: F811
    assert CONTRACT.exists(), f"contrato ausente: {CONTRACT} (gerado por `npm test` em web/)"
    ev = json.loads(CONTRACT.read_text())
    s = new_session(client)
    ev["session_id"], ev["subject_ref"] = s["session_id"], s["subject_ref"]
    ev["observed_at"] = datetime.now(UTC).isoformat()
    r = client.post("/v1/evidence", json=ev, headers=auth(s))
    assert r.status_code == 201, r.text
    assert r.json()["incident_id"]
