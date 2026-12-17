"""Testes da frente 6 (geo v1.2): flag, consentimento, proveniência, rotas sintéticas.

Somente fixtures SINTÉTICAS; nenhuma rede, nenhum dado real de localização.
"""

from __future__ import annotations

import inspect
import socket
from pathlib import Path

import pytest

from app.geo import (
    GEO_RETENTION_PLACEHOLDER,
    RULE_VERSION,
    GeoConsentRequiredError,
    GeoContinuousModeRefusedError,
    GeoDisabledError,
    GeoProvenanceRejectedError,
    compare_routes,
    geo_enabled,
    geo_retention_policy,
    summarize_route,
)
from app.geo import config as geo_config
from app.geo import routes as geo_routes

CONSENT = {
    "consent_explicit": True,
    "consent_text_version": "geo-consent-v1",
    "consent_at": "2026-12-17T12:00:00Z",
}

ROUTE_A = {
    "provenance": "SYNTHETIC",
    "frame": "ENU",
    "points": [
        {"x_m": 0.0, "y_m": 0.0, "z_m": 0.0},
        {"x_m": 30.0, "y_m": 0.0, "z_m": 3.0},
        {"x_m": 60.0, "y_m": 0.0, "z_m": 6.0},
    ],
    "stairs": [{"start_index": 1, "end_index": 2, "steps": 12, "direction": "up"}],
}

ROUTE_B = {
    "provenance": "SYNTHETIC",
    "frame": "ENU",
    "points": [
        {"x_m": 0.0, "y_m": 0.0, "z_m": 0.0},
        {"x_m": 30.0, "y_m": 20.0, "z_m": 1.0},
        {"x_m": 60.0, "y_m": 0.0, "z_m": 2.0},
    ],
    "stairs": [],
}

WGS_ROUTE = {
    "provenance": "SYNTHETIC",
    "frame": "WGS84",
    "points": [
        {"lat": -23.561684, "lon": -46.655175, "ele_m": 760.0},
        {"lat": -23.561900, "lon": -46.655175, "ele_m": 765.0},
    ],
    "stairs": [],
}


@pytest.fixture
def enabled(monkeypatch):
    monkeypatch.setenv("FG_V12_GEO", "1")


def test_flag_off_by_default(monkeypatch):
    monkeypatch.delenv("FG_V12_GEO", raising=False)
    assert geo_enabled() is False
    assert geo_enabled({}) is False
    assert geo_enabled({"FG_V12_GEO": "0"}) is False
    assert geo_enabled({"FG_V12_GEO": "1"}) is True
    with pytest.raises(GeoDisabledError) as exc:
        compare_routes(ROUTE_A, ROUTE_B, consent=CONSENT)
    assert exc.value.code == "GEO_DISABLED"


def test_consent_required_when_enabled(enabled):
    for bad in (
        None,
        {},
        {"consent_explicit": False, "consent_text_version": "v1", "consent_at": "2026-12-17T12:00:00Z"},
        {"consent_explicit": True, "consent_at": "2026-12-17T12:00:00Z"},
        {"consent_explicit": True, "consent_text_version": "v1"},
        {"consent_explicit": True, "consent_text_version": "v1", "consent_at": "not-a-date"},
    ):
        with pytest.raises(GeoConsentRequiredError) as exc:
            compare_routes(ROUTE_A, ROUTE_B, consent=bad)
        assert exc.value.code == "GEO_CONSENT_REQUIRED"


def test_non_synthetic_provenance_rejected(enabled):
    for provenance in ("LIVE", "REPLAY", None, "live"):
        route = {**ROUTE_A, "provenance": provenance}
        with pytest.raises(GeoProvenanceRejectedError) as exc:
            compare_routes(route, ROUTE_B, consent=CONSENT)
        assert exc.value.code == "GEO_PROVENANCE_REJECTED"
        assert "Q11" in str(exc.value)
        with pytest.raises(GeoProvenanceRejectedError):
            summarize_route(route)


def test_continuous_mode_refused(enabled):
    for mode in ("continuous", "tracking", "stream", None, ""):
        with pytest.raises(GeoContinuousModeRefusedError) as exc:
            compare_routes(ROUTE_A, ROUTE_B, consent=CONSENT, mode=mode)
        assert exc.value.code == "GEO_CONTINUOUS_MODE_REFUSED"


def test_route_metrics_synthetic_deterministic(enabled):
    s = summarize_route(ROUTE_A)
    assert s["provenance"] == "SYNTHETIC"
    assert s["horizontal_distance_m"] == 60.0
    assert s["distance_m"] == round(2 * (30**2 + 3**2) ** 0.5, 3)
    assert s["ascent_m"] == 6.0
    assert s["descent_m"] == 0.0
    assert s["max_incline_pct"] == 10.0
    assert s["stairs"]["segment_count"] == 1
    assert s["stairs"]["total_steps"] == 12
    assert s["stairs"]["segments"][0]["direction"] == "up"

    first = compare_routes(ROUTE_A, ROUTE_B, consent=CONSENT)
    second = compare_routes(ROUTE_A, ROUTE_B, consent=CONSENT)
    assert first == second
    assert first["rule_version"] == RULE_VERSION == "geo-rules-v1"
    assert first["provenance"] == "SYNTHETIC"
    assert first["relation"] == "alternative"
    assert first["route_a"]["stairs"]["segment_count"] == 1
    assert first["route_b"]["stairs"]["segment_count"] == 0
    assert first["delta"]["stairs_segments"] == -1
    assert first["delta"]["stairs_total_steps"] is None  # B sem steps declarados
    assert first["delta"]["ascent_m"] == -4.0
    assert first["consent"]["consent_text_version"] == "geo-consent-v1"


def test_same_route_relation_and_wgs84(enabled):
    same = compare_routes(ROUTE_A, ROUTE_A, consent=CONSENT)
    assert same["relation"] == "same"
    assert same["delta"]["distance_m"] == 0.0
    assert same["delta"]["stairs_segments"] == 0

    wgs = summarize_route(WGS_ROUTE)
    assert wgs["frame"] == "WGS84"
    assert 20.0 < wgs["horizontal_distance_m"] < 30.0  # ~24 m para 0.000216 graus de latitude
    assert wgs["ascent_m"] == 5.0
    assert wgs["stairs"]["total_steps"] is None


def test_no_network_calls(enabled, monkeypatch):
    def _boom(*args, **kwargs):
        raise AssertionError("chamada de rede proibida no módulo geo")

    monkeypatch.setattr(socket, "socket", _boom)
    monkeypatch.setattr(socket, "create_connection", _boom)
    result = compare_routes(ROUTE_A, ROUTE_B, consent=CONSENT)
    assert result["rule_version"] == "geo-rules-v1"

    # Nenhum cliente HTTP importado pelo módulo geo.
    geo_dir = Path(inspect.getfile(geo_config)).parent
    forbidden = ("import requests", "import httpx", "import urllib", "from urllib", "import aiohttp")
    for path in geo_dir.glob("*.py"):
        source = path.read_text(encoding="utf-8")
        for token in forbidden:
            assert token not in source, f"{path.name} importa cliente de rede: {token}"


def test_retention_placeholder_documented(monkeypatch):
    monkeypatch.delenv("FG_GEO_RETENTION_HOURS", raising=False)
    policy = geo_retention_policy()
    assert policy["separate_from_session_retention"] is True
    assert policy["enabled_by_default"] is False
    assert policy["default_retention_hours"] == 0
    assert policy["status"] == "placeholder_pending_PO_decision"
    assert GEO_RETENTION_PLACEHOLDER["separate_from_session_retention"] is True

    assert geo_retention_policy({"FG_GEO_RETENTION_HOURS": "12"})["default_retention_hours"] == 12
    assert geo_retention_policy({"FG_GEO_RETENTION_HOURS": "-5"})["default_retention_hours"] == 0
    assert geo_retention_policy({"FG_GEO_RETENTION_HOURS": "abc"})["default_retention_hours"] == 0

    providers = Path(inspect.getfile(geo_routes)).parent / "PROVIDERS.md"
    text = providers.read_text(encoding="utf-8")
    assert "Q11" in text
    assert "ODbL" in text
    assert "Copernicus" in text
    assert "SRTM" in text
    assert "Google Maps Platform" in text
    assert "Mapbox" in text
    assert "LGPD" in text
    assert "Nenhum provedor está integrado" in text
