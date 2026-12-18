"""Resumo de incidente (RF29/RF30): determinístico, rotulado, validado, sem LLM no caminho crítico.

Provedores falsos aqui são MOCKS DE CONTRATO: testam validação/fallback, não são LLM real.
"""

from __future__ import annotations

import time

from fastapi.testclient import TestClient

from app import summary as sm
from app.models import Incident, TimelineEntry
from app.summary import (
    SUMMARY_LABEL,
    DisabledSummaryProvider,
    allowed_refs,
    build_deterministic_summary,
    default_provider,
    external_provider_configured,
    produce_summary,
    validate_summary_output,
)

from .test_api import auth, evidence, new_session
from .test_imu_fusion import imu_evidence


def _incident_and_timeline(client: TestClient, s: dict, inc_id: str) -> tuple[Incident, list[TimelineEntry]]:
    r = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s))
    assert r.status_code == 200, r.text
    data = r.json()
    return Incident.model_validate(data["incident"]), [TimelineEntry.model_validate(e) for e in data["timeline"]]


def _fused_incident(client: TestClient, s: dict) -> str:
    r1 = client.post("/v1/evidence", json=evidence(s, event_id="evt-vis-1"), headers=auth(s))
    assert r1.status_code == 201, r1.text
    r2 = client.post("/v1/evidence", json=imu_evidence(s, event_id="evt-imu-1"), headers=auth(s))
    assert r2.status_code == 201, r2.text
    assert r2.json()["incident_id"] == r1.json()["incident_id"]
    return r1.json()["incident_id"]


# --- resumo determinístico ------------------------------------------------------


def test_rf29_summary_endpoint_is_deterministic_labelled_and_referenced(client, monkeypatch):
    # Comportamento v1.1 (sem campo `ai`): válido com FG_LLM_ENABLED desligada.
    monkeypatch.delenv("FG_LLM_ENABLED", raising=False)
    s = new_session(client)
    inc_id = _fused_incident(client, s)
    r = client.get(f"/v1/incidents/{inc_id}/summary", headers=auth(s))
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["label"] == SUMMARY_LABEL == "Resumo determinístico (não é IA)"
    assert out["kind"] == "DETERMINISTIC"
    assert out["provider"] == "deterministic"
    assert out["rules_version"] == sm.SUMMARY_RULES_VERSION
    assert out["facts"], "deve haver fatos estruturados da timeline"
    ev_ids = {"evt-vis-1", "evt-imu-1"}
    for fact in out["facts"]:
        assert fact["text"].strip()
        assert fact["refs"], "toda afirmação precisa de referência de evidência"
        assert set(fact["refs"]) <= ev_ids | {f"incident:{inc_id}"}
    joined = " ".join(f["text"] for f in out["facts"])
    assert "Evidência VISION" in joined and "Evidência IMU" in joined
    assert "Fusão tardia" in joined and "fusion:candidate_pair" in joined
    assert "Transição" in joined and "CHECK_IN" in joined
    # Limites/ausências explícitos (sem cobertura AVAILABLE no snapshot).
    assert any("cobertura" in x.lower() for x in out["limits"])
    assert any("não é IA" in x for x in out["limits"])
    # Nunca contém ação/classificação/diagnóstico.
    assert validate_summary_output(out, allowed=allowed_refs(*_incident_and_timeline(client, s, inc_id))) == []


def test_rf29_summary_is_deterministic_across_calls_and_does_not_change_incident(client):
    s = new_session(client)
    inc_id = _fused_incident(client, s)
    before_inc, before_tl = _incident_and_timeline(client, s, inc_id)
    a = client.get(f"/v1/incidents/{inc_id}/summary", headers=auth(s)).json()
    b = client.get(f"/v1/incidents/{inc_id}/summary", headers=auth(s)).json()
    assert a == b
    after_inc, after_tl = _incident_and_timeline(client, s, inc_id)
    assert after_inc == before_inc
    assert after_tl == before_tl


def test_rf29_manual_incident_summary_reports_absence_of_sensor_evidence(client):
    s = new_session(client)
    r = client.post("/v1/incidents/manual", json={"reason": "botao de teste"}, headers=auth(s))
    assert r.status_code == 201, r.text
    inc_id = r.json()["incident_id"]
    out = client.get(f"/v1/incidents/{inc_id}/summary", headers=auth(s)).json()
    assert out["kind"] == "DETERMINISTIC"
    assert out["facts"]
    assert all(f["refs"] == [f"incident:{inc_id}"] for f in out["facts"])
    assert any("Nenhuma evidência de sensor" in x for x in out["limits"])
    assert any("manual" in f["text"].lower() for f in out["facts"])


def test_rf29_summary_requires_auth_and_session_isolation(client):
    s = new_session(client)
    other = new_session(client)
    inc_id = _fused_incident(client, s)
    assert client.get(f"/v1/incidents/{inc_id}/summary").status_code == 401
    assert client.get(f"/v1/incidents/{inc_id}/summary", headers=auth(other)).status_code == 404
    assert client.get("/v1/incidents/inc-inexistente/summary", headers=auth(s)).status_code == 404


# --- validador de saída ---------------------------------------------------------


def _base_output(inc: Incident, tl: list[TimelineEntry]) -> dict:
    return build_deterministic_summary(inc, tl).model_dump()


def test_rf30_validator_rejects_unsupported_field(client):
    s = new_session(client)
    inc_id = _fused_incident(client, s)
    inc, tl = _incident_and_timeline(client, s, inc_id)
    allowed = allowed_refs(inc, tl)
    out = _base_output(inc, tl)
    assert validate_summary_output(out, allowed=allowed) == []
    out["extra_field"] = "x"
    assert any(v.startswith("unsupported_field") for v in validate_summary_output(out, allowed=allowed))
    out2 = _base_output(inc, tl)
    out2["facts"][0]["confidence"] = 0.9
    assert any(v.startswith("unsupported_fact_field") for v in validate_summary_output(out2, allowed=allowed))


def test_rf30_validator_rejects_claim_without_evidence_ref(client):
    s = new_session(client)
    inc_id = _fused_incident(client, s)
    inc, tl = _incident_and_timeline(client, s, inc_id)
    allowed = allowed_refs(inc, tl)
    out = _base_output(inc, tl)
    out["facts"][0]["refs"] = []
    assert any(v.startswith("claim_without_evidence_ref") for v in validate_summary_output(out, allowed=allowed))
    out2 = _base_output(inc, tl)
    out2["facts"][0]["refs"] = ["evt-desconhecido"]
    assert any(v.startswith("unknown_evidence_ref") for v in validate_summary_output(out2, allowed=allowed))
    out3 = _base_output(inc, tl)
    del out3["facts"][0]["refs"]
    assert any(v.startswith("claim_without_evidence_ref") for v in validate_summary_output(out3, allowed=allowed))


def test_rf30_validator_rejects_action_classification_and_diagnosis(client):
    s = new_session(client)
    inc_id = _fused_incident(client, s)
    inc, tl = _incident_and_timeline(client, s, inc_id)
    allowed = allowed_refs(inc, tl)
    ev_ref = next(iter(inc.source_event_ids))

    for key in ("action", "classification", "diagnosis", "recommendation", "severity"):
        out = _base_output(inc, tl)
        out[key] = "x"
        assert any(v.startswith("forbidden_field") for v in validate_summary_output(out, allowed=allowed)), key

    for text in (
        "Diagnóstico: fratura no quadril.",
        "Classification: high risk fall.",
        "Recomenda-se acionar emergência.",
        "The system should dispatch help.",
    ):
        out = _base_output(inc, tl)
        out["facts"] = [{"text": text, "refs": [ev_ref]}]
        assert any(v.startswith("forbidden_claim") for v in validate_summary_output(out, allowed=allowed)), text


def test_rf30_validator_rejects_wrong_label_and_invalid_limits(client):
    s = new_session(client)
    inc_id = _fused_incident(client, s)
    inc, tl = _incident_and_timeline(client, s, inc_id)
    allowed = allowed_refs(inc, tl)
    out = _base_output(inc, tl)
    out["label"] = "Resumo de IA"
    assert "invalid_label" in validate_summary_output(out, allowed=allowed)
    out2 = _base_output(inc, tl)
    out2["limits"] = [""]
    assert "limits_invalid" in validate_summary_output(out2, allowed=allowed)


# --- provedor desligado / mock de contrato / fallback ---------------------------


class FakeProvider:
    """MOCK DE CONTRATO de provedor de resumo (não é LLM real, não faz rede)."""

    def __init__(self, result=None, *, raises: Exception | None = None, sleep_s: float = 0.0):
        self.name = "fake-contract-mock"
        self.enabled = True
        self.result = result
        self.raises = raises
        self.sleep_s = sleep_s
        self.calls = 0

    def summarize(self, incident, timeline):
        self.calls += 1
        if self.sleep_s:
            time.sleep(self.sleep_s)
        if self.raises is not None:
            raise self.raises
        return self.result


def test_rf29_default_provider_is_disabled_and_does_not_need_network(monkeypatch):
    monkeypatch.delenv("FG_SUMMARY_PROVIDER", raising=False)
    assert isinstance(default_provider(), DisabledSummaryProvider)
    assert default_provider().enabled is False
    assert external_provider_configured() is False
    assert default_provider().summarize(None, []) is None  # type: ignore[arg-type]


def test_rf29_fake_provider_valid_output_is_accepted_after_validation(client):
    s = new_session(client)
    inc_id = _fused_incident(client, s)
    inc, tl = _incident_and_timeline(client, s, inc_id)
    valid = build_deterministic_summary(inc, tl).model_dump()
    valid["provider"] = "fake-contract-mock"
    provider = FakeProvider(result=valid)
    out = produce_summary(inc, tl, provider=provider)
    assert provider.calls == 1
    assert out.provider == "fake-contract-mock"
    assert out.label == SUMMARY_LABEL
    assert out.facts


def test_rf29_fake_provider_invalid_output_falls_back_to_deterministic(client):
    s = new_session(client)
    inc_id = _fused_incident(client, s)
    inc, tl = _incident_and_timeline(client, s, inc_id)
    valid = build_deterministic_summary(inc, tl).model_dump()
    for bad in (
        {**valid, "diagnosis": "fratura"},
        {**valid, "facts": [{"text": "Queda confirmada.", "refs": []}]},
        {**valid, "label": "Resumo de IA"},
        {"texto": "campo não suportado"},
    ):
        provider = FakeProvider(result=bad)
        out = produce_summary(inc, tl, provider=provider)
        assert provider.calls == 1
        assert out.kind == "DETERMINISTIC"
        assert out.provider == "deterministic"
        assert out.label == SUMMARY_LABEL


def test_rf29_fake_provider_exception_and_timeout_keep_critical_flow_intact(client):
    s = new_session(client)
    inc_id = _fused_incident(client, s)
    inc, tl = _incident_and_timeline(client, s, inc_id)

    failing = FakeProvider(raises=RuntimeError("provedor fora do ar"))
    out = produce_summary(inc, tl, provider=failing)
    assert failing.calls == 1
    assert out.kind == "DETERMINISTIC"

    slow = FakeProvider(result={"x": 1}, sleep_s=0.4)
    t0 = time.monotonic()
    out2 = produce_summary(inc, tl, provider=slow, timeout_s=0.05)
    elapsed = time.monotonic() - t0
    assert out2.kind == "DETERMINISTIC"
    assert elapsed < 0.35, f"timeout do provedor bloqueou o fluxo crítico ({elapsed:.2f} s)"

    # Incidente/timeline e ações continuam íntegros depois das falhas do provedor.
    after_inc, after_tl = _incident_and_timeline(client, s, inc_id)
    assert after_inc == inc and after_tl == tl
    r = client.post(f"/v1/incidents/{inc_id}/check-in", json={"response": "ok"}, headers=auth(s))
    assert r.status_code == 200 and r.json()["status"] == "RESOLVED"


def test_rf29_summary_can_be_omitted_without_breaking_endpoint(client, monkeypatch):
    s = new_session(client)
    inc_id = _fused_incident(client, s)

    def boom(*_a, **_k):
        raise RuntimeError("falha interna do resumo")

    monkeypatch.setattr(sm, "build_deterministic_summary", boom)
    r = client.get(f"/v1/incidents/{inc_id}/summary", headers=auth(s))
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["kind"] == "OMITTED"
    assert out["facts"] == []
    assert out["label"] == SUMMARY_LABEL
    assert any("omitido" in x.lower() for x in out["limits"])
    # Fluxo crítico intacto: timeline e estado continuam acessíveis.
    inc, _ = _incident_and_timeline(client, s, inc_id)
    assert inc.status == "CHECK_IN"


def test_rf38_summary_ai_field_only_with_flag_and_falls_back_without_key(client, monkeypatch):
    """FG_LLM_ENABLED=1 sem chave → ai DETERMINISTIC_FALLBACK, sem rede, incidente intacto."""
    s = new_session(client)
    inc = client.post("/v1/incidents/manual", json={"reason": "pedido manual de teste"}, headers=auth(s)).json()
    monkeypatch.delenv("FG_LLM_ENABLED", raising=False)
    base = client.get(f"/v1/incidents/{inc['incident_id']}/summary", headers=auth(s))
    assert base.status_code == 200 and "ai" not in base.json()
    monkeypatch.setenv("FG_LLM_ENABLED", "1")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    r = client.get(f"/v1/incidents/{inc['incident_id']}/summary", headers=auth(s))
    assert r.status_code == 200
    body = r.json()
    assert body["kind"] == "DETERMINISTIC"
    assert body["ai"]["kind"] == "DETERMINISTIC_FALLBACK"
    assert body["ai"]["provider"] == "deterministic"
    assert body["ai"]["contract_version"] == "llm-summary-output-v1"
    assert body["ai"]["statements"] and all(st["refs"] for st in body["ai"]["statements"])
    # Incidente e status não mudam.
    after = client.get(f"/v1/incidents/{inc['incident_id']}/timeline", headers=auth(s)).json()
    assert after["incident"]["status"] == inc["status"]


# --- idioma do resumo (Accept-Language; padrão pt-BR inalterado) ----------------


def test_summary_accept_language_en_localizes_facts_and_limits_without_changing_payload(client, monkeypatch):
    # Valida o payload v1.1 (sem o campo `ai` opcional da v1.2).
    monkeypatch.delenv("FG_LLM_ENABLED", raising=False)
    from app.summary import normalize_summary_lang

    assert normalize_summary_lang(None) == "pt-BR"
    assert normalize_summary_lang("pt-BR,pt;q=0.9") == "pt-BR"
    assert normalize_summary_lang("en-US,en;q=0.9") == "en"

    s = new_session(client)
    inc_id = _fused_incident(client, s)
    pt = client.get(f"/v1/incidents/{inc_id}/summary", headers=auth(s)).json()
    en_headers = {**auth(s), "Accept-Language": "en-US,en;q=0.9"}
    en = client.get(f"/v1/incidents/{inc_id}/summary", headers=en_headers).json()
    # Mesmo formato/payload (mesmas chaves, refs e rótulo), texto em inglês.
    assert set(en.keys()) == set(pt.keys())
    assert en["label"] == SUMMARY_LABEL
    assert en["kind"] == pt["kind"] == "DETERMINISTIC"
    assert [f["refs"] for f in en["facts"]] == [f["refs"] for f in pt["facts"]]
    joined_en = " ".join(f["text"] for f in en["facts"])
    assert "VISION evidence" in joined_en and "Late fusion by rule" in joined_en
    assert "Transition from" in joined_en and "CHECK_IN" in joined_en
    assert any("deterministic rules" in x for x in en["limits"])
    assert not any("Evidência" in f["text"] or "Fusão" in f["text"] for f in en["facts"])
    # Continua passando no validador (sem termos proibidos em inglês).
    inc, tl = _incident_and_timeline(client, s, inc_id)
    assert validate_summary_output(en, allowed=allowed_refs(inc, tl)) == []
    assert validate_summary_output(pt, allowed=allowed_refs(inc, tl)) == []
