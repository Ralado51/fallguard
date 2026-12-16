"""Replay IMU (RF06, RF07) e fusão tardia determinística (RF08–RF10).

Fixtures SINTÉTICAS de contrato (série sintética autoral): provam regras, não validação
em humanos nem desempenho de dataset.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from .test_api import auth, care_auth, evidence, new_session


def now_iso() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def imu_evidence(s: dict, event_id: str = "evt-imu-0001", **over) -> dict:
    ev = {
        "schema_version": "1.0",
        "event_id": event_id,
        "session_id": s["session_id"],
        "subject_ref": s["subject_ref"],
        "source": "IMU",
        "input_mode": "SYNTHETIC",
        "source_id": "synthetic-imu-impact-v1",
        "observed_at": now_iso(),
        "sequence": 1,
        "quality": {"state": "VALID", "reasons": []},
        "kind": "POSSIBLE_IMPACT_TRANSITION",
        "features": {
            "unit_normalization": "SI",
            "sampling_rate_hz": 50.0,
            "window_s": 5.0,
            "magnitude_peak_ms2": 42.3,
            "angular_velocity_peak_rad_s": 6.5,
            "energy": 980.0,
            "recovery_s": 0.4,
            "media_offset_s": 0.0,
        },
        "detector_version": "imu-rules-v1",
        "provenance_ref": "manifest:synthetic-imu-impact-v1@sha256:0123456789ab",
    }
    ev.update(over)
    return ev


def no_impact_evidence(s: dict, event_id: str = "evt-imu-ni", **over) -> dict:
    return imu_evidence(
        s,
        event_id,
        kind="NO_IMPACT_OBSERVED",
        features={
            "unit_normalization": "SI",
            "sampling_rate_hz": 50.0,
            "window_s": 5.0,
            "magnitude_peak_ms2": 10.2,
            "angular_velocity_peak_rad_s": 0.4,
            "energy": 480.0,
            "recovery_s": -1,
            "media_offset_s": 0.0,
        },
        **over,
    )


# --- RF06 / RF07 ---------------------------------------------------------------


def test_rf06_valid_imu_evidence_creates_candidate_incident(client):
    s = new_session(client)
    r = client.post("/v1/evidence", json=imu_evidence(s), headers=auth(s))
    assert r.status_code == 201, r.text
    inc_id = r.json()["incident_id"]
    assert inc_id
    inc = client.get("/v1/incidents", headers=auth(s)).json()[0]
    assert inc["status"] == "CHECK_IN"
    assert any("imu:POSSIBLE_IMPACT_TRANSITION" in x for x in inc["reasons"])
    tl = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["timeline"]
    ev = tl[0]["evidence"]
    assert ev["source"] == "IMU" and ev["detector_version"] == "imu-rules-v1"
    assert ev["input_mode"] == "SYNTHETIC"
    assert ev["provenance_ref"].startswith("manifest:")


def test_rf07_invalid_window_is_recorded_with_reason_and_no_incident(client):
    s = new_session(client)
    ev = imu_evidence(
        s,
        quality={"state": "INVALID", "reasons": ["gap_exceeds_max:0.600s"]},
        kind="NO_IMPACT_OBSERVED",
        features={
            "unit_normalization": "SI",
            "sampling_rate_hz": 50.0,
            "window_s": 5.0,
            "magnitude_peak_ms2": 0.0,
            "angular_velocity_peak_rad_s": 0.0,
            "energy": 0.0,
            "recovery_s": -1,
            "media_offset_s": 0.0,
        },
    )
    r = client.post("/v1/evidence", json=ev, headers=auth(s))
    assert r.status_code == 201, r.text
    assert r.json()["incident_id"] is None
    assert "INVALID" in r.json()["note"]
    assert client.get("/v1/incidents", headers=auth(s)).json() == []


def test_rf06_unknown_unit_invalid_window_accepted(client):
    s = new_session(client)
    ev = imu_evidence(
        s,
        quality={"state": "INVALID", "reasons": ["unknown_accel_unit"]},
        kind="NO_IMPACT_OBSERVED",
        features={
            "unit_normalization": "unknown",
            "sampling_rate_hz": 0,
            "window_s": 0,
            "magnitude_peak_ms2": 0,
            "angular_velocity_peak_rad_s": 0,
            "energy": 0,
            "recovery_s": -1,
            "media_offset_s": 0.0,
        },
    )
    r = client.post("/v1/evidence", json=ev, headers=auth(s))
    assert r.status_code == 201, r.text
    assert r.json()["incident_id"] is None


def test_imu_semantics_reject_incoherent_evidence(client):
    s = new_session(client)
    bad_cases = [
        # candidato abaixo do limiar declarado
        imu_evidence(s, "e1", features={**imu_evidence(s)["features"], "magnitude_peak_ms2": 10.0}),
        # fonte errada para detector IMU
        imu_evidence(s, "e2", source="VISION"),
        # NO_IMPACT acima dos limiares
        imu_evidence(s, "e3", kind="NO_IMPACT_OBSERVED"),
        # janela inválida tentando ser candidato
        imu_evidence(s, "e4", quality={"state": "INVALID", "reasons": ["gap"]}),
        # proveniência SYNTHETIC fora do manifesto
        imu_evidence(s, "e5", provenance_ref="unverified-local-file"),
        # sem media_offset em SYNTHETIC
        imu_evidence(s, "e6", features={k: v for k, v in imu_evidence(s)["features"].items() if k != "media_offset_s"}),
    ]
    for ev in bad_cases:
        r = client.post("/v1/evidence", json=ev, headers=auth(s))
        assert r.status_code == 422, (ev["event_id"], r.status_code, r.text)


# --- RF08 / RF09 / RF10: fusão tardia ------------------------------------------


def test_rf08_vision_then_imu_same_window_fuse_into_one_incident(client):
    s = new_session(client)
    t = now_iso()
    rv = client.post("/v1/evidence", json=evidence(s, "evt-vis", observed_at=t), headers=auth(s))
    assert rv.status_code == 201, rv.text
    inc_id = rv.json()["incident_id"]
    ri = client.post("/v1/evidence", json=imu_evidence(s, "evt-imu", observed_at=t), headers=auth(s))
    assert ri.status_code == 201, ri.text
    assert ri.json()["incident_id"] == inc_id  # mesmo incidente
    incidents = client.get("/v1/incidents", headers=auth(s)).json()
    assert len(incidents) == 1
    assert set(incidents[0]["source_event_ids"]) == {"evt-vis", "evt-imu"}
    tl = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["timeline"]
    fusion_entries = [e for e in tl if e["type"] == "FUSION"]
    assert len(fusion_entries) == 1
    f = fusion_entries[0]
    assert f["rule_version"] == "fusion-rules-v1"
    for rule in ("fusion:same_session", "fusion:subject_match", "fusion:candidate_pair"):
        assert rule in f["reasons"]
    assert any("temporal_window" in r for r in f["reasons"])


def test_rf08_imu_then_vision_fuses_symmetrically(client):
    s = new_session(client)
    t = now_iso()
    ri = client.post("/v1/evidence", json=imu_evidence(s, "evt-imu", observed_at=t), headers=auth(s))
    inc_id = ri.json()["incident_id"]
    rv = client.post("/v1/evidence", json=evidence(s, "evt-vis", observed_at=t), headers=auth(s))
    assert rv.json()["incident_id"] == inc_id
    assert len(client.get("/v1/incidents", headers=auth(s)).json()) == 1


def test_rf09_outside_temporal_window_does_not_correlate(client):
    s = new_session(client)
    t0 = datetime.now(UTC) - timedelta(seconds=1)
    rv = client.post("/v1/evidence", json=evidence(s, "evt-vis", observed_at=t0.isoformat()), headers=auth(s))
    assert rv.status_code == 201, rv.text
    ri = client.post(
        "/v1/evidence",
        json=imu_evidence(s, "evt-imu", observed_at=(t0 + timedelta(seconds=10)).isoformat()),
        headers=auth(s),
    )
    assert ri.status_code == 201, ri.text
    assert ri.json()["incident_id"] != rv.json()["incident_id"]
    assert len(client.get("/v1/incidents", headers=auth(s)).json()) == 2


def test_rf09_other_session_evidence_never_fuses(client):
    a, b = new_session(client), new_session(client)
    t = now_iso()
    assert client.post("/v1/evidence", json=evidence(a, "evt-a", observed_at=t), headers=auth(a)).status_code == 201
    r = client.post("/v1/evidence", json=imu_evidence(b, "evt-b", observed_at=t), headers=auth(b))
    assert r.status_code == 201, r.text
    assert len(client.get("/v1/incidents", headers=auth(b)).json()) == 1
    tl = client.get(f"/v1/incidents/{r.json()['incident_id']}/timeline", headers=auth(b)).json()["timeline"]
    assert not any(e["type"] == "FUSION" for e in tl)


def test_rf10_divergent_imu_keeps_incident_open_and_uncertainty(client):
    s = new_session(client)
    t = now_iso()
    inc_id = client.post("/v1/evidence", json=evidence(s, "evt-vis", observed_at=t), headers=auth(s)).json()["incident_id"]
    before = client.get("/v1/incidents", headers=auth(s)).json()[0]

    r = client.post("/v1/evidence", json=no_impact_evidence(s, "evt-imu-ni", observed_at=t), headers=auth(s))
    assert r.status_code == 201, r.text
    assert r.json()["incident_id"] == inc_id

    after = client.get("/v1/incidents", headers=auth(s)).json()[0]
    # RF10: sinal contrário NÃO cancela nem resolve automaticamente.
    assert after["status"] == before["status"] == "CHECK_IN"
    assert after["audit_version"] == before["audit_version"] + 1
    tl = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["timeline"]
    f = [e for e in tl if e["type"] == "FUSION"][-1]
    assert "fusion:divergent_signal" in f["reasons"]
    assert "fusion:retains_incident" in f["reasons"]
    assert "fusion:no_auto_cancel" in f["reasons"]
    # A evidência divergente é preservada na timeline.
    assert any(e["type"] == "EVIDENCE" and e["evidence"]["event_id"] == "evt-imu-ni" for e in tl)


def test_rf10_divergent_signal_does_not_touch_resolved_incident(client):
    s = new_session(client)
    t = now_iso()
    inc_id = client.post("/v1/evidence", json=evidence(s, "evt-vis", observed_at=t), headers=auth(s)).json()["incident_id"]
    assert client.post(f"/v1/incidents/{inc_id}/resolve", json={"reason": "teste"}, headers=care_auth(s)).status_code == 200
    before = client.get("/v1/incidents", headers=auth(s)).json()[0]
    r = client.post("/v1/evidence", json=no_impact_evidence(s, "evt-imu-ni", observed_at=t), headers=auth(s))
    assert r.status_code == 201, r.text
    after = client.get("/v1/incidents", headers=auth(s)).json()[0]
    assert after["status"] == "RESOLVED"
    assert after["audit_version"] == before["audit_version"]
    assert after["updated_at"] == before["updated_at"]


# --- bordas da fusão (RF08–RF10, RF20, RF21) -----------------------------------


def test_duplicate_evidence_does_not_duplicate_fusion(client):
    s = new_session(client)
    t = now_iso()
    rv = client.post("/v1/evidence", json=evidence(s, "evt-vis", observed_at=t), headers=auth(s))
    inc_id = rv.json()["incident_id"]
    ri = client.post("/v1/evidence", json=imu_evidence(s, "evt-imu", observed_at=t), headers=auth(s))
    assert ri.status_code == 201 and ri.json()["incident_id"] == inc_id
    # Reenvio idêntico da evidência IMU: 200 duplicate, sem novo incidente nem nova entrada de fusão.
    dup = client.post("/v1/evidence", json=imu_evidence(s, "evt-imu", observed_at=t), headers=auth(s))
    assert dup.status_code == 200 and dup.json()["status"] == "duplicate"
    assert dup.json()["incident_id"] == inc_id
    assert len(client.get("/v1/incidents", headers=auth(s)).json()) == 1
    tl = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["timeline"]
    assert sum(1 for e in tl if e["type"] == "FUSION") == 1
    # Mesmo event_id com conteúdo diferente → 409 (sem efeito colateral).
    changed = imu_evidence(s, "evt-imu", observed_at=t, sequence=2)
    assert client.post("/v1/evidence", json=changed, headers=auth(s)).status_code == 409
    tl2 = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["timeline"]
    assert len(tl2) == len(tl)


def test_late_cross_modality_evidence_outside_window_is_not_fused(client):
    s = new_session(client)
    t = datetime.now(UTC)
    # Visão observada em t; IMU chega depois mas foi observado 30 s antes (fora da janela de 2 s).
    rv = client.post("/v1/evidence", json=evidence(s, "evt-vis", observed_at=t.isoformat()), headers=auth(s))
    inc_v = rv.json()["incident_id"]
    late_t = (t - timedelta(seconds=30)).isoformat()
    ri = client.post("/v1/evidence", json=imu_evidence(s, "evt-imu", observed_at=late_t), headers=auth(s))
    assert ri.status_code == 201, ri.text
    assert ri.json()["incident_id"] != inc_v
    assert len(client.get("/v1/incidents", headers=auth(s)).json()) == 2
    tl = client.get(f"/v1/incidents/{ri.json()['incident_id']}/timeline", headers=auth(s)).json()["timeline"]
    ev = tl[0]["evidence"]
    assert ev["delay_s"] >= 25  # atraso registrado
    assert not any(e["type"] == "FUSION" for e in tl)


def test_out_of_order_cross_modality_still_fuses_within_window(client):
    s = new_session(client)
    t = datetime.now(UTC)
    # IMU observado em t+0.5 chega primeiro; visão observada em t chega depois (ordem invertida).
    ri = client.post(
        "/v1/evidence",
        json=imu_evidence(s, "evt-imu", observed_at=(t + timedelta(seconds=0.5)).isoformat()),
        headers=auth(s),
    )
    inc_id = ri.json()["incident_id"]
    rv = client.post("/v1/evidence", json=evidence(s, "evt-vis", observed_at=t.isoformat()), headers=auth(s))
    assert rv.status_code == 201, rv.text
    assert rv.json()["incident_id"] == inc_id
    assert len(client.get("/v1/incidents", headers=auth(s)).json()) == 1
    tl = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["timeline"]
    assert any(e["type"] == "FUSION" and "fusion:candidate_pair" in e["reasons"] for e in tl)


def test_out_of_order_same_stream_late_evidence_does_not_fuse_or_regress(client):
    s = new_session(client)
    t = datetime.now(UTC)
    rv = client.post("/v1/evidence", json=evidence(s, "evt-vis-2", sequence=2, observed_at=t.isoformat()), headers=auth(s))
    inc_id = rv.json()["incident_id"]
    # Mesma fonte/stream com sequência regressiva e observação antiga: fora de ordem, fora da janela.
    old = evidence(s, "evt-vis-1", sequence=1, observed_at=(t - timedelta(seconds=60)).isoformat())
    r = client.post("/v1/evidence", json=old, headers=auth(s))
    assert r.status_code == 201, r.text
    tl_new = client.get(f"/v1/incidents/{r.json()['incident_id']}/timeline", headers=auth(s)).json()["timeline"]
    ev = tl_new[0]["evidence"]
    assert ev["ordering"] == "out_of_order"
    assert ev["delay_s"] >= 55
    # Incidente original intocado.
    orig = [i for i in client.get("/v1/incidents", headers=auth(s)).json() if i["incident_id"] == inc_id][0]
    assert orig["audit_version"] == 2


def test_divergence_after_acknowledged_keeps_state(client):
    s = new_session(client)
    t = now_iso()
    inc_id = client.post("/v1/evidence", json=evidence(s, "evt-vis", observed_at=t), headers=auth(s)).json()["incident_id"]
    headers = {"Authorization": f"Bearer {s['caregiver_token']}"}
    assert client.post(f"/v1/incidents/{inc_id}/check-in", json={"response": "need_help"}, headers=auth(s)).status_code == 200
    assert client.post(f"/v1/incidents/{inc_id}/receipt", headers=headers).status_code == 200
    assert client.post(f"/v1/incidents/{inc_id}/ack", headers=headers).status_code == 200
    before = client.get("/v1/incidents", headers=auth(s)).json()[0]
    assert before["status"] == "ACKNOWLEDGED"
    r = client.post("/v1/evidence", json=no_impact_evidence(s, "evt-imu-ni", observed_at=t), headers=auth(s))
    assert r.status_code == 201, r.text
    after = client.get("/v1/incidents", headers=auth(s)).json()[0]
    assert after["status"] == "ACKNOWLEDGED"
    assert after["audit_version"] == before["audit_version"] + 1


def test_divergence_outside_window_is_not_attached(client):
    s = new_session(client)
    t = datetime.now(UTC)
    inc_id = client.post(
        "/v1/evidence", json=evidence(s, "evt-vis", observed_at=t.isoformat()), headers=auth(s)
    ).json()["incident_id"]
    before = client.get("/v1/incidents", headers=auth(s)).json()[0]
    r = client.post(
        "/v1/evidence",
        json=no_impact_evidence(s, "evt-imu-ni", observed_at=(t - timedelta(seconds=30)).isoformat()),
        headers=auth(s),
    )
    assert r.status_code == 201, r.text
    assert r.json()["incident_id"] is None
    after = client.get("/v1/incidents", headers=auth(s)).json()[0]
    assert after["status"] == before["status"]
    assert after["audit_version"] == before["audit_version"]
