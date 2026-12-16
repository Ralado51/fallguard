"""Cobertura (PRD §8.2; RF11, RF12) com RELÓGIO VIRTUAL (PRD §9.2: "teste de relógio virtual").

Heartbeats são fixtures sintéticas de contrato: provam as regras, não uma fonte real.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from app.coverage import CoveragePolicy, LastHeartbeat, aggregate, modality_state
from app.main import app, get_clock

from .test_api import auth, evidence, new_session

P = CoveragePolicy(heartbeat_interval_s=2, stale_after_s=6, unavailable_after_s=12)
T0 = datetime(2026, 12, 17, 12, 0, 0, tzinfo=UTC)


def hb(at=T0, active=True, q="VALID", reasons=()):
    return LastHeartbeat(
        last_seen_at=at, active=active, quality_state=q, quality_reasons=list(reasons),
        input_mode="LIVE", source_id="webcam", clock_skew_s=0.0,
    )


# --- regras puras -------------------------------------------------------------


@pytest.mark.parametrize(
    "last,dt,expected",
    [
        (None, 0, "UNKNOWN"),
        (hb(), 0, "AVAILABLE"),
        (hb(), 5.999, "AVAILABLE"),
        (hb(), 6.0, "DEGRADED"),  # stale exatamente no limite
        (hb(), 11.999, "DEGRADED"),
        (hb(), 12.0, "UNAVAILABLE"),
        (hb(), 3600, "UNAVAILABLE"),
        (hb(active=False), 0, "UNAVAILABLE"),  # fonte parada explicitamente
        (hb(q="DEGRADED", reasons=["core_out_of_frame:23"]), 0, "DEGRADED"),
        (hb(q="INVALID", reasons=["no_landmarks"]), 0, "DEGRADED"),
    ],
)
def test_modality_state_rules(last, dt, expected):
    state, reasons, _ = modality_state(last, T0 + timedelta(seconds=dt), P)
    assert state == expected
    if expected != "AVAILABLE":
        assert reasons, "estado não-disponível sempre tem motivo"


def test_quality_reasons_are_propagated():
    _, reasons, _ = modality_state(hb(q="DEGRADED", reasons=["core_out_of_frame:23"]), T0, P)
    assert reasons == ["quality_degraded", "core_out_of_frame:23"]


@pytest.mark.parametrize(
    "states,expected",
    [
        ({"VISION": "UNKNOWN", "IMU": "UNKNOWN"}, "NO_COVERAGE"),
        ({"VISION": "UNAVAILABLE", "IMU": "UNAVAILABLE"}, "NO_COVERAGE"),
        ({"VISION": "UNAVAILABLE", "IMU": "UNKNOWN"}, "NO_COVERAGE"),
        ({"VISION": "AVAILABLE", "IMU": "UNKNOWN"}, "PARTIAL"),
        ({"VISION": "DEGRADED", "IMU": "UNAVAILABLE"}, "PARTIAL"),
        ({"VISION": "AVAILABLE", "IMU": "AVAILABLE"}, "COVERED"),
    ],
)
def test_aggregate(states, expected):
    assert aggregate(states) == expected


# --- API com relógio virtual ---------------------------------------------------


class VirtualClock:
    def __init__(self, t: datetime):
        self.t = t

    def __call__(self) -> datetime:
        return self.t

    def advance(self, s: float) -> None:
        self.t += timedelta(seconds=s)


@pytest.fixture
def clock():
    c = VirtualClock(datetime.now(UTC))
    app.dependency_overrides[get_clock] = lambda: c
    yield c
    app.dependency_overrides.pop(get_clock, None)


def beat(client, s, seq, *, stream="stream-1", active=True, q="VALID", reasons=(), sent_at=None, modality="VISION"):
    return client.post(
        "/v1/coverage/heartbeat",
        json={
            "schema_version": "1.0",
            "modality": modality,
            "input_mode": "LIVE",
            "source_id": "webcam",
            "stream_id": stream,
            "sent_at": (sent_at or datetime.now(UTC)).isoformat(),
            "sequence": seq,
            "active": active,
            "quality": {"state": q, "reasons": list(reasons)},
        },
        headers=auth(s),
    )


def cov(client, s):
    r = client.get("/v1/coverage", headers=auth(s))
    assert r.status_code == 200
    return r.json()


def test_full_lifecycle_with_virtual_clock(client, clock):
    s = new_session(client)
    c = cov(client, s)
    assert c["overall"] == "NO_COVERAGE"
    assert {m: v["state"] for m, v in c["modalities"].items()} == {"VISION": "UNKNOWN", "IMU": "UNKNOWN"}

    assert beat(client, s, 1).json()["accepted"] is True
    c = cov(client, s)
    assert c["modalities"]["VISION"]["state"] == "AVAILABLE"
    assert c["modalities"]["IMU"]["state"] == "UNKNOWN"  # sem fonte IMU: desconhecido, nunca "ok"
    assert c["overall"] == "PARTIAL"
    assert c["policy"]["rules_version"] == "coverage-rules-v1"

    clock.advance(6)
    assert cov(client, s)["modalities"]["VISION"]["state"] == "DEGRADED"
    clock.advance(6)
    c = cov(client, s)
    assert c["modalities"]["VISION"]["state"] == "UNAVAILABLE"
    assert c["overall"] == "NO_COVERAGE"

    beat(client, s, 2)  # nova evidência válida: volta a disponível
    assert cov(client, s)["modalities"]["VISION"]["state"] == "AVAILABLE"


def test_degraded_quality_and_explicit_stop(client, clock):
    s = new_session(client)
    beat(client, s, 1, q="DEGRADED", reasons=["no_person"])
    v = cov(client, s)["modalities"]["VISION"]
    assert v["state"] == "DEGRADED" and "no_person" in v["reasons"]
    beat(client, s, 2, active=False)
    v = cov(client, s)["modalities"]["VISION"]
    assert v["state"] == "UNAVAILABLE" and v["reasons"] == ["source_stopped"]


def test_out_of_order_heartbeat_ignored_but_new_stream_accepted(client, clock):
    s = new_session(client)
    beat(client, s, 5)
    clock.advance(1)
    r = beat(client, s, 3, active=False)  # atrasado no mesmo stream
    assert r.json()["accepted"] is False
    assert cov(client, s)["modalities"]["VISION"]["state"] == "AVAILABLE"
    # Página recarregada: novo stream recomeça em 0 e é aceito.
    assert beat(client, s, 0, stream="stream-2", active=False).json()["accepted"] is True
    assert cov(client, s)["modalities"]["VISION"]["state"] == "UNAVAILABLE"


def test_clock_skew_is_measured(client, clock):
    s = new_session(client)
    beat(client, s, 1, sent_at=clock.t - timedelta(seconds=3))
    assert cov(client, s)["modalities"]["VISION"]["clock_skew_s"] == pytest.approx(3.0, abs=0.01)


def test_coverage_is_isolated_per_session(client, clock):
    a, b = new_session(client), new_session(client)
    beat(client, a, 1)
    assert cov(client, b)["modalities"]["VISION"]["state"] == "UNKNOWN"


def test_rf12_losing_all_coverage_keeps_incident_open(client, clock):
    s = new_session(client)
    beat(client, s, 1)
    inc_id = client.post("/v1/evidence", json=evidence(s), headers=auth(s)).json()["incident_id"]
    before = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()

    clock.advance(60)
    assert cov(client, s)["overall"] == "NO_COVERAGE"
    after = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()
    assert after["incident"]["status"] == "CANDIDATE"
    assert after == before  # cobertura nunca altera nem resolve incidentes


def test_incident_snapshot_records_real_coverage(client):
    s = new_session(client)
    inc_id = client.post("/v1/evidence", json=evidence(s, "evt-1"), headers=auth(s)).json()["incident_id"]
    inc = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["incident"]
    assert inc["coverage_snapshot"] == {"VISION": "UNKNOWN", "IMU": "UNKNOWN"}

    beat(client, s, 1)
    inc_id = client.post("/v1/evidence", json=evidence(s, "evt-2", sequence=2), headers=auth(s)).json()["incident_id"]
    inc = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s)).json()["incident"]
    assert inc["coverage_snapshot"] == {"VISION": "AVAILABLE", "IMU": "UNKNOWN"}


@pytest.mark.parametrize(
    "mutate,code",
    [
        (lambda b: b.update(quality={"state": "VALID", "reasons": ["x"]}), 422),
        (lambda b: b.update(quality={"state": "DEGRADED", "reasons": []}), 422),
        (lambda b: b.update(modality="AUDIO"), 422),
        (lambda b: b.update(frame="data:image/jpeg;base64,AAAA"), 422),
        (lambda b: b.update(sent_at="2026-12-17T12:00:00"), 422),
    ],
)
def test_heartbeat_validation(client, mutate, code):
    s = new_session(client)
    body = {
        "schema_version": "1.0", "modality": "VISION", "input_mode": "LIVE", "source_id": "webcam",
        "stream_id": "s1", "sent_at": datetime.now(UTC).isoformat(), "sequence": 1, "active": True,
        "quality": {"state": "VALID", "reasons": []},
    }
    mutate(body)
    assert client.post("/v1/coverage/heartbeat", json=body, headers=auth(s)).status_code == code


def test_coverage_requires_auth(client):
    assert client.get("/v1/coverage").status_code == 401
    assert client.post("/v1/coverage/heartbeat", json={}).status_code == 401
