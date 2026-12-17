"""Testes dos contratos compartilhados da v1.2 (contracts/v1.2/*.json).

Os arquivos são JSON Schema 2020-12; o validador abaixo cobre só o subconjunto de palavras-chave
usado por estes contratos (sem dependência externa). Fixtures de contrato: todas SINTÉTICAS.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest

V12 = Path(__file__).resolve().parents[2] / "contracts" / "v1.2"
ENVELOPE = V12 / "evidence-envelope.v2.json"
EVENTS = V12 / "events.v2.json"
CAPABILITIES = V12 / "capabilities.v2.json"
LLM = V12 / "llm-summary.v1.json"
HEARTBEAT = V12 / "heartbeat.v2.json"

FILES = [ENVELOPE, EVENTS, CAPABILITIES, LLM, HEARTBEAT]


def _load(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text())


def _resolve(ref: str, root: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    if ref.startswith("#/"):
        node: Any = root
        for part in ref[2:].split("/"):
            node = node[part]
        return node, root
    file_part, _, fragment = ref.partition("#")
    target = _load(V12 / file_part)
    if fragment:
        return _resolve("#" + fragment, target)
    return target, target


def _type_ok(value: Any, expected: str) -> bool:
    if expected == "object":
        return isinstance(value, dict)
    if expected == "array":
        return isinstance(value, list)
    if expected == "string":
        return isinstance(value, str)
    if expected == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if expected == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if expected == "boolean":
        return isinstance(value, bool)
    if expected == "null":
        return value is None
    raise AssertionError(f"tipo não suportado no validador de teste: {expected}")


def _validate(schema: dict[str, Any], value: Any, root: dict[str, Any], path: str = "$") -> None:
    if "$ref" in schema:
        target, target_root = _resolve(schema["$ref"], root)
        _validate(target, value, target_root, path)
        return
    if "const" in schema:
        assert value == schema["const"], f"{path}: esperado const {schema['const']!r}, veio {value!r}"
    if "enum" in schema:
        assert value in schema["enum"], f"{path}: {value!r} fora do enum"
    if "type" in schema:
        types = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        assert any(_type_ok(value, t) for t in types), f"{path}: tipo {type(value).__name__} != {types}"
    if isinstance(value, str):
        if "pattern" in schema:
            assert re.search(schema["pattern"], value), f"{path}: {value!r} não casa {schema['pattern']}"
        if "minLength" in schema:
            assert len(value) >= schema["minLength"], f"{path}: curto demais"
        if "maxLength" in schema:
            assert len(value) <= schema["maxLength"], f"{path}: longo demais"
        if schema.get("format") == "date-time":
            assert re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$", value), (
                f"{path}: date-time inválido {value!r}"
            )
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema:
            assert value >= schema["minimum"], f"{path}: abaixo do mínimo"
        if "maximum" in schema:
            assert value <= schema["maximum"], f"{path}: acima do máximo"
        if "exclusiveMinimum" in schema:
            assert value > schema["exclusiveMinimum"], f"{path}: deve ser > mínimo"
    if isinstance(value, list):
        if "minItems" in schema:
            assert len(value) >= schema["minItems"], f"{path}: itens insuficientes"
        if "maxItems" in schema:
            assert len(value) <= schema["maxItems"], f"{path}: itens demais"
        if "items" in schema:
            for i, item in enumerate(value):
                _validate(schema["items"], item, root, f"{path}[{i}]")
    if isinstance(value, dict):
        if "minProperties" in schema:
            assert len(value) >= schema["minProperties"], f"{path}: propriedades insuficientes"
        if "maxProperties" in schema:
            assert len(value) <= schema["maxProperties"], f"{path}: propriedades demais"
        for key in schema.get("required", []):
            assert key in value, f"{path}: campo obrigatório ausente {key!r}"
        props = schema.get("properties", {})
        extra = schema.get("additionalProperties", True)
        for key, val in value.items():
            if key in props:
                _validate(props[key], val, root, f"{path}.{key}")
            elif extra is False:
                raise AssertionError(f"{path}: campo não permitido {key!r}")
            elif isinstance(extra, dict):
                _validate(extra, val, root, f"{path}.{key}")
    for sub in schema.get("allOf", []):
        _validate(sub, value, root, path)
    if "if" in schema:
        try:
            _validate(schema["if"], value, root, path)
            matched = True
        except AssertionError:
            matched = False
        if matched and "then" in schema:
            _validate(schema["then"], value, root, path)


def _envelope_examples() -> list[dict[str, Any]]:
    return _load(ENVELOPE)["examples"]


def test_contract_files_are_valid_json_schema_documents():
    for path in FILES:
        doc = _load(path)
        assert doc["$schema"] == "https://json-schema.org/draft/2020-12/schema"
        assert doc["$id"].endswith(path.name)
        assert doc["title"]


def test_envelope_examples_are_valid():
    schema = _load(ENVELOPE)
    examples = schema["examples"]
    assert len(examples) >= 2
    for ex in examples:
        _validate(schema, ex, schema)


def test_envelope_v2_requires_v2_fields_and_idempotency_pair():
    schema = _load(ENVELOPE)
    ex = _envelope_examples()[0]
    assert schema["x-idempotency-key"] == ["session_id", "event_id"]
    for field in (
        "device_id",
        "device_kind",
        "body_position",
        "clock_state",
        "clock_sync",
        "capabilities",
        "sampling_effective_hz",
        "quality",
        "provenance",
    ):
        assert field in schema["required"]
        bad = {k: v for k, v in ex.items() if k != field}
        with pytest.raises(AssertionError):
            _validate(schema, bad, schema)


def test_envelope_rejects_unknown_field_and_bad_values():
    schema = _load(ENVELOPE)
    ex = _envelope_examples()[0]
    with pytest.raises(AssertionError):
        _validate(schema, {**ex, "received_at": "2026-12-17T12:00:01Z"}, schema)
    with pytest.raises(AssertionError):
        _validate(schema, {**ex, "body_position": "KNEE"}, schema)
    with pytest.raises(AssertionError):
        _validate(schema, {**ex, "input_mode": "REALTIME"}, schema)
    with pytest.raises(AssertionError):
        _validate(schema, {**ex, "clock_state": "GUESSED"}, schema)


def test_derived_events_require_refs_and_rule_version():
    schema = _load(ENVELOPE)
    derived = _envelope_examples()[1]
    assert derived["kind"] == "GAIT_WINDOW_SUMMARY"
    no_refs = {k: v for k, v in derived.items() if k != "refs"}
    with pytest.raises(AssertionError):
        _validate(schema, no_refs, schema)
    empty_refs = {**derived, "refs": []}
    with pytest.raises(AssertionError):
        _validate(schema, empty_refs, schema)
    no_rule = {k: v for k, v in derived.items() if k != "rule_version"}
    with pytest.raises(AssertionError):
        _validate(schema, no_rule, schema)


def test_event_feature_shapes_match_events_contract():
    events = _load(EVENTS)
    envelope = _load(ENVELOPE)
    kind_enum = envelope["properties"]["kind"]["enum"]
    for kind in ("STAIR_CANDIDATE", "STUMBLE_CANDIDATE", "GAIT_WINDOW_SUMMARY", "ACTIVITY_SEGMENT"):
        assert kind in kind_enum
        assert kind in events["$defs"]
    for ex in events["examples"]:
        _validate(events["$defs"][ex["kind"]], ex["features"], events)
    # Fixture completa do GAIT_WINDOW_SUMMARY do envelope valida contra o schema do evento.
    gait = _envelope_examples()[1]
    _validate(events["$defs"][gait["kind"]], gait["features"], events)
    bad = {"direction": "SIDEWAYS", "flights_candidate": 1, "window_s": 12.0, "sensor_basis": "ACCEL+BARO"}
    with pytest.raises(AssertionError):
        _validate(events["$defs"]["STAIR_CANDIDATE"], bad, events)
    bad_stairs = {**bad, "direction": "UP", "sensor_basis": "ACCEL+BARO", "extra": 1}
    with pytest.raises(AssertionError):
        _validate(events["$defs"]["STAIR_CANDIDATE"], bad_stairs, events)


def test_capabilities_contract_covers_device_sensor_position_and_states():
    schema = _load(CAPABILITIES)
    for ex in schema["examples"]:
        _validate(schema, ex, schema)
    states = schema["$defs"]["CoverageState"]["enum"]
    assert "NOT_SUPPORTED" in states and "NO_COVERAGE" in states
    matrix = schema["x-device-matrix"]
    kinds = {row["device_kind"] for row in matrix}
    assert kinds == set(schema["$defs"]["DeviceKind"]["enum"])
    phone = next(row for row in matrix if row["device_kind"] == "PHONE_ANDROID")
    assert any(s.startswith("BARO") for s in phone["sensors"])
    wear = next(row for row in matrix if row["device_kind"] == "WEAR_OS")
    assert wear["positions"] == ["WRIST"]
    bad = {
        "coverage": [
            {
                "device_id": "d1",
                "device_kind": "PHONE_ANDROID",
                "sensor": "ACCEL",
                "body_position": "KNEE",
                "state": "AVAILABLE",
                "rule_version": "coverage-rules-v2",
            }
        ],
        "aggregate": "AVAILABLE",
        "rule_version": "coverage-rules-v2",
    }
    with pytest.raises(AssertionError):
        _validate(schema, bad, schema)


def test_llm_contract_examples_are_valid_and_refs_bounded():
    schema = _load(LLM)
    inp, out = schema["examples"]
    _validate(schema["$defs"]["Input"], inp, schema)
    _validate(schema["$defs"]["Output"], out, schema)
    input_refs = {r for f in inp["facts"] for r in f["refs"]}
    for st in out["statements"]:
        assert set(st["refs"]) <= input_refs


def test_llm_output_rejects_unsupported_field_refs_and_forbidden_text():
    schema = _load(LLM)
    _, out = schema["examples"]
    with pytest.raises(AssertionError):
        _validate(schema["$defs"]["Output"], {**out, "action": "cancel_alert"}, schema)
    with pytest.raises(AssertionError):
        _validate(
            schema["$defs"]["Output"],
            {**out, "statements": [{"text": "sem referência", "refs": []}]},
            schema,
        )
    with pytest.raises(AssertionError):
        _validate(schema["$defs"]["Output"], {**out, "label": "Resumo de IA"}, schema)
    with pytest.raises(AssertionError):
        _validate(schema["$defs"]["Input"], {**schema["examples"][0], "facts": []}, schema)
    rules = schema["x-validation-rules"]
    assert "diagnóstico" in rules["forbidden_text_terms_pt"]
    assert "diagnosis" in rules["forbidden_text_terms_en"]
    assert rules["statement_refs_must_subset_of_input_refs"] is True


def test_all_contract_files_are_tracked_in_git():
    import subprocess

    for path in FILES:
        rel = path.relative_to(V12.parents[1])
        r = subprocess.run(
            ["git", "ls-files", "--error-unmatch", str(rel)],
            cwd=path.parents[2],
            capture_output=True,
            text=True,
        )
        assert r.returncode == 0, f"contrato não versionado: {rel}"


def test_heartbeat_v2_contract_is_frozen_and_serverside_received_at():
    schema = _load(HEARTBEAT)
    ex = schema["examples"][0]
    _validate(schema, ex, schema)
    for field in ("schema_version", "session_id", "device_id", "device_kind", "body_position", "sensors",
                  "clock_state", "sent_at", "sequence", "active", "quality"):
        assert field in schema["required"]
        bad = {k: v for k, v in ex.items() if k != field}
        with pytest.raises(AssertionError):
            _validate(schema, bad, schema)
    with pytest.raises(AssertionError):
        _validate(schema, {**ex, "received_at": "2026-12-17T12:00:01Z"}, schema)
    with pytest.raises(AssertionError):
        _validate(schema, {**ex, "body_position": "KNEE"}, schema)
    baro = [s for s in ex["sensors"] if s["sensor"] == "BARO"][0]
    assert baro["available"] is False
