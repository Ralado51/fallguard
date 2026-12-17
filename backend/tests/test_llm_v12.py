"""Testes do módulo LLM opcional v1.2 (RF38) — contrato, flag, fallback, privacidade.

Provedores falsos usados aqui são MOCKS DE CONTRATO (transporte injetado): NENHUMA chamada
de rede real é feita e nenhuma chave real é usada. O provedor Gemini real não é exercitado.
"""

from __future__ import annotations

import ast
import copy
import json
import logging
import time
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pytest

from app.llm import (
    AI_LABEL,
    INPUT_CONTRACT_VERSION,
    OUTPUT_CONTRACT_VERSION,
    InputRejected,
    LlmConfig,
    LlmSummaryService,
    TransportError,
    TransportTimeout,
    build_input,
    load_config,
    validate_input,
    validate_output,
)
from app.llm.gemini import GeminiTransport

FAKE_KEY = "SECRET-TEST-KEY-do-not-leak-123"
NOW = datetime(2026, 12, 17, 12, 0, 0, tzinfo=timezone.utc)


def sample_facts() -> list[dict[str, Any]]:
    return [
        {
            "fact_id": "f1",
            "type": "EVIDENCE",
            "at": "2026-12-17T12:00:00.000Z",
            "text": "Possível impacto (IMU, SYNTHETIC), qualidade VALID",
            "refs": ["evt-phone-0001"],
        },
        {
            "fact_id": "f2",
            "type": "TRANSITION",
            "at": "2026-12-17T12:00:01.000Z",
            "text": "Incidente aberto em CHECK_IN",
            "refs": ["incident:inc-0001"],
        },
    ]


def valid_ai_output() -> dict[str, Any]:
    return {
        "contract_version": OUTPUT_CONTRACT_VERSION,
        "label": AI_LABEL,
        "kind": "AI_GENERATED",
        "statements": [
            {
                "text": "Foi registrada uma evidência de possível impacto no pulso com qualidade VALID.",
                "refs": ["evt-phone-0001"],
            },
            {
                "text": "O incidente foi aberto em CHECK_IN.",
                "refs": ["incident:inc-0001"],
            },
        ],
        "limits": ["Sem evidência de barômetro"],
    }


class FakeTransport:
    """MOCK DE CONTRATO: transporte falso injetado; registra chamadas e não usa rede."""

    def __init__(self, response: Any = None, *, error: Exception | None = None, delay_s: float = 0.0):
        self.response = response if response is not None else valid_ai_output()
        self.error = error
        self.delay_s = delay_s
        self.calls: list[dict[str, Any]] = []

    def generate(self, *, model: str, api_key: str, input_payload: dict[str, Any], timeout_s: float) -> dict[str, Any]:
        self.calls.append(
            {"model": model, "api_key": api_key, "input_payload": copy.deepcopy(input_payload), "timeout_s": timeout_s}
        )
        if self.delay_s:
            time.sleep(self.delay_s)
        if self.error is not None:
            raise self.error
        return copy.deepcopy(self.response)


def make_service(
    transport: FakeTransport,
    *,
    enabled: bool = True,
    api_key: str | None = FAKE_KEY,
    timeout_s: float = 3.0,
    max_per_session: int = 1,
    max_per_day: int = 20,
    clock=None,
) -> LlmSummaryService:
    cfg = LlmConfig(
        enabled=enabled,
        model="gemini-test-model",
        timeout_s=timeout_s,
        max_per_session=max_per_session,
        max_per_day=max_per_day,
        api_key=api_key,
    )
    return LlmSummaryService(cfg, transport=transport, clock=clock or (lambda: NOW))


# --- flag e configuração ---------------------------------------------------------


class SpyEnv(dict):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.key_accessed = False

    def get(self, key, default=None):
        if key == "GEMINI_API_KEY":
            self.key_accessed = True
            raise AssertionError("GEMINI_API_KEY não pode ser lida com a flag desligada")
        return super().get(key, default)

    def __getitem__(self, key):
        if key == "GEMINI_API_KEY":
            self.key_accessed = True
            raise AssertionError("GEMINI_API_KEY não pode ser lida com a flag desligada")
        return super().__getitem__(key)


def test_flag_off_by_default_no_key_read_no_network_fallback():
    env = SpyEnv({"GEMINI_API_KEY": FAKE_KEY})
    cfg = load_config(env)
    assert cfg.enabled is False
    assert cfg.api_key is None
    assert env.key_accessed is False
    assert cfg.model == "gemini-2.5-flash"
    assert cfg.timeout_s == 3.0
    assert cfg.max_per_session == 1
    assert cfg.max_per_day == 20

    transport = FakeTransport()
    svc = LlmSummaryService(cfg, transport=transport)
    out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts(), limits=["Sem barômetro"])
    assert transport.calls == []
    assert out["kind"] == "DETERMINISTIC_FALLBACK"
    assert out["label"] == AI_LABEL == "gerado por IA"
    assert out["provider"] == "deterministic"
    assert out["statements"]
    assert all(stmt["refs"] for stmt in out["statements"])
    assert validate_output(out, allowed_refs={"evt-phone-0001", "incident:inc-0001"}) == []
    assert any("llm_desligado" in lim for lim in out["limits"])


def test_env_config_parsing_defaults_and_overrides():
    cfg = load_config({})
    assert cfg.enabled is False and cfg.api_key is None
    cfg2 = load_config(
        {
            "FG_LLM_ENABLED": "1",
            "GEMINI_API_KEY": "  " + FAKE_KEY + "  ",
            "FG_LLM_MODEL": "gemini-x",
            "FG_LLM_TIMEOUT_S": "1.5",
            "FG_LLM_MAX_PER_SESSION": "3",
            "FG_LLM_MAX_PER_DAY": "7",
        }
    )
    assert cfg2.enabled is True
    assert cfg2.api_key == FAKE_KEY
    assert cfg2.model == "gemini-x"
    assert cfg2.timeout_s == 1.5
    assert cfg2.max_per_session == 3
    assert cfg2.max_per_day == 7
    # Valores inválidos caem nos padrões (sem crash).
    cfg3 = load_config({"FG_LLM_ENABLED": "on", "FG_LLM_TIMEOUT_S": "abc", "FG_LLM_MAX_PER_DAY": "-1"})
    assert cfg3.timeout_s == 3.0 and cfg3.max_per_day == 20
    assert cfg3.api_key is None


def test_missing_key_with_flag_on_falls_back_without_crash():
    transport = FakeTransport()
    svc = make_service(transport, enabled=True, api_key=None)
    out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    assert transport.calls == []
    assert out["kind"] == "DETERMINISTIC_FALLBACK"
    assert out["label"] == AI_LABEL
    assert any("chave_ausente" in lim for lim in out["limits"])


# --- sucesso com provedor falso (mock de contrato) -------------------------------


def test_fake_transport_success_returns_ai_generated_with_valid_refs():
    transport = FakeTransport()
    svc = make_service(transport)
    out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    assert len(transport.calls) == 1
    call = transport.calls[0]
    assert call["model"] == "gemini-test-model"
    assert call["api_key"] == FAKE_KEY
    # Entrada enviada ao provedor segue o contrato e só tem fatos estruturados com refs.
    assert validate_input(call["input_payload"]) == []
    assert call["input_payload"]["contract_version"] == INPUT_CONTRACT_VERSION
    assert all("name" not in f and "location" not in f and "video" not in f for f in call["input_payload"]["facts"])
    assert out["kind"] == "AI_GENERATED"
    assert out["label"] == "gerado por IA"
    assert out["provider"] == "gemini"
    assert out["model"] == "gemini-test-model"
    assert out["statements"] == valid_ai_output()["statements"]
    allowed = {"evt-phone-0001", "incident:inc-0001"}
    assert validate_output(out, allowed_refs=allowed) == []
    assert all(set(s["refs"]) <= allowed for s in out["statements"])


# --- saída inválida -> fallback ---------------------------------------------------


def _mutate(fn):
    out = valid_ai_output()
    fn(out)
    return out


@pytest.mark.parametrize(
    "bad_output",
    [
        _mutate(lambda o: o.update({"action": "cancelar"})),  # chave extra
        _mutate(lambda o: o.update({"diagnosis": "queda"})),  # chave proibida
        _mutate(lambda o: o.update({"label": "Resumo determinístico (não é IA)"})),  # rótulo errado
        _mutate(lambda o: o.update({"kind": "DETERMINISTIC_FALLBACK"})),  # kind não é AI_GENERATED
        _mutate(lambda o: o["statements"][0].update({"refs": []})),  # afirmação sem ref
        _mutate(lambda o: o["statements"][0].update({"refs": ["evt-inexistente"]})),  # ref fora da entrada
        _mutate(lambda o: o["statements"][0].update({"text": "O paciente recebeu diagnóstico de queda."})),
        _mutate(lambda o: o["statements"][0].update({"text": "We recommend treatment and diagnosis."})),
        _mutate(lambda o: o["statements"][0].update({"text": "Classificação de risco: alto."})),
        _mutate(lambda o: o["statements"][0].update({"refs": ["evt-phone-0001", "incident:inc-0001"], "severity": "high"})),
        _mutate(lambda o: o.update({"statements": "não é lista"})),
        "não é objeto",
    ],
)
def test_invalid_output_rejected_to_deterministic_fallback(bad_output):
    transport = FakeTransport(bad_output)
    svc = make_service(transport)
    out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    assert len(transport.calls) == 1
    assert out["kind"] == "DETERMINISTIC_FALLBACK"
    assert out["label"] == AI_LABEL
    assert out["provider"] == "deterministic"
    assert any("saida_invalida" in lim for lim in out["limits"])
    assert validate_output(out, allowed_refs={"evt-phone-0001", "incident:inc-0001"}) == []


def test_validate_output_direct_contract_rules():
    allowed = {"evt-phone-0001", "incident:inc-0001"}
    assert validate_output(valid_ai_output(), allowed_refs=allowed) == []
    bad = valid_ai_output()
    bad["label"] = "gerado por IA!"  # rótulo não é exatamente o const do contrato
    assert "invalid_label" in validate_output(bad, allowed_refs=allowed)
    bad2 = valid_ai_output()
    bad2["statements"][0]["refs"] = ["evt-outro"]
    assert any(v.startswith("statement_ref_unknown") for v in validate_output(bad2, allowed_refs=allowed))
    bad3 = valid_ai_output()
    bad3["limits"] = ["Avaliação clínica e triage."]
    assert any("forbidden_term" in v for v in validate_output(bad3, allowed_refs=allowed))
    bad4 = valid_ai_output()
    bad4["risk_level"] = "ALTO"
    assert any("unsupported_output_field" in v for v in validate_output(bad4, allowed_refs=allowed))


# --- timeout e erro HTTP -> fallback ---------------------------------------------


def test_timeout_falls_back_promptly():
    transport = FakeTransport(delay_s=0.4)
    svc = make_service(transport, timeout_s=0.05)
    start = time.monotonic()
    out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    elapsed = time.monotonic() - start
    assert elapsed < 0.35
    assert out["kind"] == "DETERMINISTIC_FALLBACK"
    assert any("timeout" in lim for lim in out["limits"])


def test_transport_error_falls_back():
    transport = FakeTransport(error=TransportError("http_error:500"))
    svc = make_service(transport)
    out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    assert out["kind"] == "DETERMINISTIC_FALLBACK"
    assert any("falha_provedor" in lim for lim in out["limits"])


def test_transport_timeout_exception_falls_back():
    transport = FakeTransport(error=TransportTimeout("timeout"))
    svc = make_service(transport)
    out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    assert out["kind"] == "DETERMINISTIC_FALLBACK"
    assert any("timeout" in lim for lim in out["limits"])


def test_unexpected_transport_exception_never_raises_and_never_leaks_key():
    transport = FakeTransport(error=RuntimeError(f"boom {FAKE_KEY}"))
    svc = make_service(transport)
    out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    assert out["kind"] == "DETERMINISTIC_FALLBACK"
    assert FAKE_KEY not in json.dumps(out)


def test_gemini_transport_http_error_is_generic_and_key_not_in_url(monkeypatch):
    captured: dict[str, Any] = {}

    def fake_urlopen(request, timeout=0):
        captured["url"] = request.full_url
        captured["headers"] = dict(request.header_items())
        captured["timeout"] = timeout
        raise urllib.error.HTTPError(request.full_url, 500, "err", hdrs=None, fp=None)

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)
    tr = GeminiTransport()
    with pytest.raises(TransportError) as excinfo:
        tr.generate(model="gemini-test", api_key=FAKE_KEY, input_payload={"a": 1}, timeout_s=2.0)
    assert "http_error:500" in str(excinfo.value)
    assert FAKE_KEY not in str(excinfo.value)
    assert FAKE_KEY not in repr(excinfo.value)
    assert FAKE_KEY not in captured["url"]
    header_values = " ".join(str(v) for v in captured["headers"].values())
    assert FAKE_KEY in header_values
    assert captured["timeout"] == 2.0


def test_gemini_transport_parses_fake_http_response(monkeypatch):
    body = {
        "candidates": [
            {"content": {"parts": [{"text": json.dumps(valid_ai_output())}]}}
        ]
    }

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return json.dumps(body).encode("utf-8")

    monkeypatch.setattr("urllib.request.urlopen", lambda request, timeout=0: FakeResponse())
    tr = GeminiTransport()
    result = tr.generate(model="gemini-test", api_key=FAKE_KEY, input_payload={"a": 1}, timeout_s=2.0)
    assert result == valid_ai_output()


# --- tetos por sessão e por dia ---------------------------------------------------


def test_per_session_cap_enforced():
    transport = FakeTransport()
    svc = make_service(transport, max_per_session=1, max_per_day=20)
    first = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    second = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    assert first["kind"] == "AI_GENERATED"
    assert second["kind"] == "DETERMINISTIC_FALLBACK"
    assert any("limite_session_cap" in lim for lim in second["limits"])
    assert len(transport.calls) == 1
    # Outra sessão ainda pode chamar (dentro do teto diário).
    third = svc.summarize(session_id="sess-2", incident_id="inc-2", facts=sample_facts())
    assert third["kind"] == "AI_GENERATED"
    assert len(transport.calls) == 2


def test_per_day_cap_enforced_with_injectable_clock():
    now = [NOW]
    transport = FakeTransport()
    svc = make_service(transport, max_per_session=5, max_per_day=2, clock=lambda: now[0])
    assert svc.summarize(session_id="s1", incident_id="i1", facts=sample_facts())["kind"] == "AI_GENERATED"
    assert svc.summarize(session_id="s2", incident_id="i2", facts=sample_facts())["kind"] == "AI_GENERATED"
    blocked = svc.summarize(session_id="s3", incident_id="i3", facts=sample_facts())
    assert blocked["kind"] == "DETERMINISTIC_FALLBACK"
    assert any("limite_day_cap" in lim for lim in blocked["limits"])
    assert len(transport.calls) == 2
    # No dia seguinte o contador diário zera.
    now[0] = NOW + timedelta(days=1)
    assert svc.summarize(session_id="s4", incident_id="i4", facts=sample_facts())["kind"] == "AI_GENERATED"
    assert len(transport.calls) == 3


# --- chave nunca aparece em logs/erros/repr ---------------------------------------


def test_key_never_in_repr_logs_or_output(caplog):
    cfg = LlmConfig(enabled=True, api_key=FAKE_KEY)
    assert FAKE_KEY not in repr(cfg)
    assert FAKE_KEY not in str(cfg)
    transport = FakeTransport(error=RuntimeError(f"provider failed with {FAKE_KEY}"))
    svc = make_service(transport)
    assert FAKE_KEY not in repr(svc)
    with caplog.at_level(logging.DEBUG):
        out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=sample_facts())
    assert out["kind"] == "DETERMINISTIC_FALLBACK"
    assert FAKE_KEY not in json.dumps(out)
    assert FAKE_KEY not in caplog.text


# --- construtor de entrada: só fatos estruturados com refs, sem dados pessoais ---


@pytest.mark.parametrize("field", ["name", "nome", "video", "audio", "location", "localizacao", "gps", "email", "phone"])
def test_input_builder_refuses_personal_fields(field):
    facts = sample_facts()
    facts[0][field] = "dado sensível"
    with pytest.raises(InputRejected) as excinfo:
        build_input(session_id="sess-1", incident_id="inc-1", facts=facts)
    assert any("forbidden_personal_field" in r for r in excinfo.value.reasons)
    # Mensagem de erro não carrega o valor pessoal.
    assert "dado sensível" not in str(excinfo.value)


def test_input_builder_refuses_email_in_text_and_missing_refs():
    facts = sample_facts()
    facts[0]["text"] = "Contato joao@example.com sobre a queda"
    with pytest.raises(InputRejected) as excinfo:
        build_input(session_id="sess-1", incident_id="inc-1", facts=facts)
    assert any("forbidden_personal_data_in_text" in r for r in excinfo.value.reasons)
    assert "joao@example.com" not in str(excinfo.value)

    facts2 = sample_facts()
    facts2[0]["refs"] = []
    with pytest.raises(InputRejected):
        build_input(session_id="sess-1", incident_id="inc-1", facts=facts2)

    facts3 = sample_facts()
    facts3[0]["refs"] = ["ref com espaço"]
    with pytest.raises(InputRejected):
        build_input(session_id="sess-1", incident_id="inc-1", facts=facts3)


def test_input_builder_builds_only_contract_facts_with_refs():
    payload = build_input(
        session_id="sess-1",
        incident_id="inc-1",
        facts=sample_facts(),
        limits=["Sem evidência de barômetro"],
    )
    assert validate_input(payload) == []
    assert set(payload.keys()) == {"contract_version", "session_id", "incident_id", "facts", "limits"}
    assert payload["contract_version"] == INPUT_CONTRACT_VERSION
    for fact in payload["facts"]:
        assert set(fact) <= {"fact_id", "type", "at", "text", "value", "refs"}
        assert fact["refs"]
    assert payload["limits"] == ["Sem evidência de barômetro"]


def test_rejected_input_returns_omitted_never_raises():
    facts = sample_facts()
    facts[0]["name"] = "Pessoa Exemplo"
    transport = FakeTransport()
    svc = make_service(transport)
    out = svc.summarize(session_id="sess-1", incident_id="inc-1", facts=facts)
    assert transport.calls == []
    assert out["kind"] == "OMITTED"
    assert out["label"] == AI_LABEL
    assert out["statements"] == []
    assert "Pessoa Exemplo" not in json.dumps(out)
    assert validate_output(out) == []


# --- isolamento do caminho crítico ------------------------------------------------


def test_llm_module_never_imports_or_calls_incident_alert_modules():
    llm_dir = Path(__file__).resolve().parents[1] / "app" / "llm"
    forbidden = ("app.incidents", "app.alerts", "app.summary", "app.store", "app.main", "app.events", "app.gateway")
    for path in sorted(llm_dir.glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not alias.name.startswith(forbidden), f"{path.name}: {alias.name}"
                    if alias.name == "app":
                        raise AssertionError(f"{path.name}: importa app")
            elif isinstance(node, ast.ImportFrom):
                module = node.module or ""
                assert not module.startswith(forbidden), f"{path.name}: {module}"
                if module == "app" or (node.level and module.startswith(("incidents", "alerts", "summary", "store"))):
                    raise AssertionError(f"{path.name}: from {module} import ...")
                if module == "" and node.level:
                    # imports relativos dentro de app.llm apenas
                    assert all((alias.name or "").startswith(("contract", "gemini", "service")) for alias in node.names)


def test_summarize_does_not_mutate_input_facts():
    facts = sample_facts()
    before = copy.deepcopy(facts)
    transport = FakeTransport()
    svc = make_service(transport)
    svc.summarize(session_id="sess-1", incident_id="inc-1", facts=facts)
    assert facts == before
    # Também não devolve estado de incidente/alerta: só as chaves do contrato de saída.
    out = svc.summarize(session_id="sess-2", incident_id="inc-2", facts=facts)
    assert set(out) <= {"contract_version", "label", "kind", "statements", "limits", "provider", "model"}
