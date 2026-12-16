"""Validação semântica (evidence-validation-v1).

Regressão da sonda da auditoria de 16/12/2026: 10 payloads semanticamente inválidos eram
aceitos e abriam incidente. Fixtures SINTÉTICAS de contrato (não são dados reais).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from .test_api import auth, client, evidence, new_session  # noqa: F401  (fixture)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def feats(**over):
    f = {
        "trunk_orientation": "near_horizontal",
        "tracking_state": "adequate",
        "trunk_inclination_deg": 84.2,
        "hip_drop_torso": 1.07,
        "transition_s": 0.6,
        "hold_s": 1.0,
        "media_offset_s": 4.1,
        "quality_rules": "quality-v1",
    }
    f.update(over)
    return f


REJECT = {
    "source=USER com tipo visual": (dict(source="USER"), "source_kind_mismatch:USER->POSSIBLE_POSTURE_TRANSITION"),
    "source=IMU com features visuais": (dict(source="IMU"), "source_kind_mismatch:IMU->POSSIBLE_POSTURE_TRANSITION"),
    "source=CAREGIVER": (dict(source="CAREGIVER"), "source_kind_mismatch:CAREGIVER->POSSIBLE_POSTURE_TRANSITION"),
    "features vazias": (dict(features={}), "feature_invalid:trunk_orientation"),
    "detector desconhecido": (dict(detector_version="qualquer-coisa"), "unknown_detector_version:qualquer-coisa"),
    "observed_at em 2099": (dict(observed_at="2099-01-01T00:00:00Z"), "observed_at_in_future"),
    "observed_at em 1990": (dict(observed_at="1990-01-01T00:00:00Z"), "observed_at_before_session"),
    "VALID com motivos de falha": (
        dict(quality={"state": "VALID", "reasons": ["core_out_of_frame:23"]}),
        "quality_valid_with_failure_reasons",
    ),
    "orientação contraditória": (
        dict(features=feats(trunk_orientation="upright", trunk_inclination_deg=5)),
        "feature_invalid:trunk_orientation",
    ),
    "inclinação abaixo do limiar do próprio detector": (
        dict(features=feats(trunk_inclination_deg=30)),
        "feature_inconsistent:trunk_inclination_deg",
    ),
    "queda de quadril insuficiente": (dict(features=feats(hip_drop_torso=0.1)), "feature_inconsistent:hip_drop_torso"),
    "transição lenta demais": (dict(features=feats(transition_s=4.0)), "feature_inconsistent:transition_s"),
    "permanência curta": (dict(features=feats(hold_s=0.2)), "feature_inconsistent:hold_s"),
    "feature numérica como texto": (dict(features=feats(hold_s="1.0")), "feature_missing_or_not_number:hold_s"),
    "LIVE com tempo de mídia": (
        dict(input_mode="LIVE", provenance_ref="live-webcam"),
        "live_with_media_offset",
    ),
    "REPLAY sem tempo de mídia": (dict(features=feats(media_offset_s=None), input_mode="REPLAY"), "replay_requires_media_offset_s"),
    "SYNTHETIC sem manifesto": (
        dict(provenance_ref="unverified-local-file"),
        "synthetic_requires_manifest_provenance",
    ),
    "REPLAY com proveniência desconhecida": (
        dict(input_mode="REPLAY", provenance_ref="qualquer"),
        "replay_provenance_unknown",
    ),
    "regras de qualidade desconhecidas": (dict(features=feats(quality_rules="quality-v9")), "feature_invalid:quality_rules"),
}


@pytest.mark.parametrize("name", list(REJECT))
def test_semantically_invalid_evidence_is_rejected_without_incident(client, name):  # noqa: F811
    over, expected = REJECT[name]
    s = new_session(client)
    r = client.post("/v1/evidence", json=evidence(s, **over), headers=auth(s))
    assert r.status_code == 422, r.text
    detail = r.json()["detail"]
    assert detail["code"] == "semantic_validation_failed"
    assert detail["validation_version"] == "evidence-validation-v1"
    assert expected in detail["violations"]
    assert client.get("/v1/incidents", headers=auth(s)).json() == []


def test_valid_live_evidence_is_accepted(client):  # noqa: F811
    s = new_session(client)
    ev = evidence(s, input_mode="LIVE", provenance_ref="live-webcam", features=feats(media_offset_s=None))
    assert client.post("/v1/evidence", json=ev, headers=auth(s)).status_code == 201


def test_unverified_replay_is_accepted_but_flagged_on_incident(client):  # noqa: F811
    s = new_session(client)
    ev = evidence(s, input_mode="REPLAY", provenance_ref="unverified-local-file", source_id="unverified-abc")
    inc_id = client.post("/v1/evidence", json=ev, headers=auth(s)).json()["incident_id"]
    inc = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["incident"]
    assert "source:unverified" in inc["reasons"]
    assert "input:REPLAY" in inc["reasons"]


def test_synthetic_input_is_marked_on_incident(client):  # noqa: F811
    s = new_session(client)
    inc_id = client.post("/v1/evidence", json=evidence(s), headers=auth(s)).json()["incident_id"]
    inc = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["incident"]
    assert "input:SYNTHETIC" in inc["reasons"]


# --- RF21 (parcial): ordem e atraso ------------------------------------------


def test_regressive_sequence_is_accepted_as_out_of_order_with_delay(client):  # noqa: F811
    s = new_session(client)
    now = datetime.now(UTC)
    a = evidence(s, "evt-a", sequence=5, observed_at=_iso(now))
    b = evidence(s, "evt-b", sequence=3, observed_at=_iso(now - timedelta(seconds=2)))
    assert client.post("/v1/evidence", json=a, headers=auth(s)).status_code == 201
    rb = client.post("/v1/evidence", json=b, headers=auth(s))
    assert rb.status_code == 201
    tl = client.get(f"/v1/incidents/{rb.json()['incident_id']}/timeline", headers=auth(s)).json()
    rec = tl["timeline"][0]["evidence"]
    assert rec["ordering"] == "out_of_order"
    assert rec["delay_s"] >= 2.0
    assert rec["validation_version"] == "evidence-validation-v1"
    assert "arrival:out_of_order" in tl["incident"]["reasons"]


def test_reusing_sequence_for_another_event_conflicts(client):  # noqa: F811
    s = new_session(client)
    assert client.post("/v1/evidence", json=evidence(s, "evt-a", sequence=1), headers=auth(s)).status_code == 201
    r = client.post("/v1/evidence", json=evidence(s, "evt-b", sequence=1), headers=auth(s))
    assert r.status_code == 409
    assert "sequência já usada" in r.json()["detail"]
