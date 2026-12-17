"""Contrato do resumo LLM v1.2 (`contracts/v1.2/llm-summary.v1.json`).

Validação de entrada e saída com biblioteca padrão apenas (sem dependências novas).
- Entrada: SOMENTE fatos estruturados com referências de evidência; sem nome, vídeo,
  áudio, localização ou texto livre com dado pessoal.
- Saída: chaves permitidas, rótulo fixo "gerado por IA", `kind` no enum do contrato,
  toda afirmação com refs não vazias e subconjunto das refs da entrada, e nenhum termo
  de ação/diagnóstico/classificação/recomendação clínica (pt/en) do contrato.

A lista de termos proibidos é lida do próprio contrato (`x-validation-rules`) para
manter uma única fonte de verdade; há cópia embutida idêntica como reserva.
"""

from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Mapping

CONTRACT_PATH = Path(__file__).resolve().parents[3] / "contracts" / "v1.2" / "llm-summary.v1.json"

INPUT_CONTRACT_VERSION = "llm-summary-input-v1"
OUTPUT_CONTRACT_VERSION = "llm-summary-output-v1"
AI_LABEL = "gerado por IA"

FACT_TYPES = (
    "EVIDENCE",
    "TRANSITION",
    "FUSION",
    "COVERAGE",
    "SUMMARY",
    "MOBILITY_CANDIDATE",
    "USER_REQUEST",
    "DEVICE",
)
OUTPUT_KINDS = ("AI_GENERATED", "DETERMINISTIC_FALLBACK", "OMITTED")
PROVIDERS = ("gemini", "deterministic", "none")

EVENT_REF_RE = re.compile(r"^[A-Za-z0-9._:\-]{1,80}$")

INPUT_KEYS = {"contract_version", "session_id", "incident_id", "facts", "limits"}
FACT_KEYS = {"fact_id", "type", "at", "text", "value", "refs"}
STATEMENT_KEYS = {"text", "refs"}
ALLOWED_OUTPUT_KEYS = {
    "contract_version",
    "label",
    "kind",
    "statements",
    "limits",
    "provider",
    "model",
}

_FALLBACK_FORBIDDEN_PT = [
    "diagnóstico",
    "diagnostico",
    "prescrever",
    "prescrição",
    "prescricao",
    "tratamento",
    "emergência médica",
    "emergencia medica",
    "recomendo",
    "recomendação",
    "recomendacao",
    "classificação de risco",
    "classificacao de risco",
    "cancelar alerta",
    "encerrar incidente",
    "triagem",
]
_FALLBACK_FORBIDDEN_EN = [
    "diagnosis",
    "diagnose",
    "prescribe",
    "prescription",
    "treatment",
    "medical emergency",
    "recommend",
    "risk level",
    "cancel alert",
    "close incident",
    "triage",
]

# Campos que nunca podem aparecer na entrada (dados pessoais/mídia/localização).
FORBIDDEN_FACT_KEY_PARTS = (
    "name",
    "nome",
    "video",
    "vídeo",
    "audio",
    "áudio",
    "location",
    "localiz",
    "latitude",
    "longitude",
    "coord",
    "gps",
    "geo",
    "email",
    "e-mail",
    "phone",
    "telefone",
    "cpf",
    "address",
    "endereco",
    "endereço",
    "face",
    "image",
    "imagem",
    "photo",
    "foto",
    "patient",
    "paciente",
    "birth",
    "nascimento",
    "device_owner",
    "user_name",
)

# Chaves de ação/diagnóstico/classificação proibidas em qualquer objeto de saída.
FORBIDDEN_OUTPUT_KEY_PARTS = (
    "action",
    "acao",
    "ação",
    "diagnos",
    "diagnóst",
    "diagnost",
    "classif",
    "risk",
    "risco",
    "recommend",
    "recomend",
    "prescri",
    "treatment",
    "tratamento",
    "emergency",
    "emergência",
    "dispatch",
    "decision",
    "conclusion",
    "conclus",
    "triage",
)

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")


def _load_forbidden_terms() -> tuple[tuple[str, ...], tuple[str, ...]]:
    try:
        data = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
        rules = data.get("x-validation-rules", {})
        pt = tuple(str(t).casefold() for t in rules.get("forbidden_text_terms_pt", []))
        en = tuple(str(t).casefold() for t in rules.get("forbidden_text_terms_en", []))
        if pt and en:
            return pt, en
    except (OSError, ValueError, TypeError):
        pass
    return (
        tuple(t.casefold() for t in _FALLBACK_FORBIDDEN_PT),
        tuple(t.casefold() for t in _FALLBACK_FORBIDDEN_EN),
    )


FORBIDDEN_TEXT_TERMS_PT, FORBIDDEN_TEXT_TERMS_EN = _load_forbidden_terms()
FORBIDDEN_TEXT_TERMS = FORBIDDEN_TEXT_TERMS_PT + FORBIDDEN_TEXT_TERMS_EN


def is_event_ref(value: Any) -> bool:
    return isinstance(value, str) and bool(EVENT_REF_RE.match(value))


def _is_iso_datetime(value: Any) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return False
    return True


def _is_scalar(value: Any) -> bool:
    return value is None or isinstance(value, (str, int, float, bool))


def _find_forbidden_key_part(key: str, parts: tuple[str, ...]) -> str | None:
    low = key.casefold()
    for part in parts:
        if part.casefold() in low:
            return part
    return None


def find_forbidden_terms(text: str) -> list[str]:
    low = text.casefold()
    return [term for term in FORBIDDEN_TEXT_TERMS if term in low]


def validate_fact(fact: Any, idx: int) -> list[str]:
    v: list[str] = []
    if not isinstance(fact, dict):
        return [f"fact_not_object:{idx}"]
    for key in fact:
        if not isinstance(key, str):
            v.append(f"fact_key_invalid:{idx}")
            continue
        part = _find_forbidden_key_part(key, FORBIDDEN_FACT_KEY_PARTS)
        if part is not None:
            v.append(f"forbidden_personal_field:{key}")
        elif key not in FACT_KEYS:
            v.append(f"unsupported_fact_field:{key}")
    for req in ("fact_id", "type", "at", "refs"):
        if req not in fact:
            v.append(f"fact_missing_field:{req}:{idx}")
    fid = fact.get("fact_id")
    if "fact_id" in fact and (not isinstance(fid, str) or not (1 <= len(fid) <= 80)):
        v.append(f"fact_id_invalid:{idx}")
    if "type" in fact and fact.get("type") not in FACT_TYPES:
        v.append(f"fact_type_invalid:{idx}")
    if "at" in fact and not _is_iso_datetime(fact.get("at")):
        v.append(f"fact_at_invalid:{idx}")
    if "text" in fact:
        text = fact.get("text")
        if not isinstance(text, str) or len(text) > 280:
            v.append(f"fact_text_invalid:{idx}")
        elif EMAIL_RE.search(text):
            v.append(f"forbidden_personal_data_in_text:{idx}")
    if "value" in fact and not _is_scalar(fact.get("value")):
        v.append(f"fact_value_invalid:{idx}")
    refs = fact.get("refs")
    if "refs" in fact:
        if not isinstance(refs, list) or not refs:
            v.append(f"fact_refs_missing:{idx}")
        else:
            for ref in refs:
                if not is_event_ref(ref):
                    v.append(f"fact_ref_invalid:{idx}")
    return v


def validate_limits(limits: Any) -> list[str]:
    if not isinstance(limits, list):
        return ["limits_not_list"]
    v: list[str] = []
    if len(limits) > 16:
        v.append("limits_too_many")
    for i, item in enumerate(limits):
        if not isinstance(item, str) or len(item) > 280:
            v.append(f"limit_invalid:{i}")
        elif EMAIL_RE.search(item):
            v.append(f"forbidden_personal_data_in_limit:{i}")
    return v


def validate_input(payload: Any) -> list[str]:
    """Valida a entrada no formato `Input` do contrato. Retorna lista de violações."""
    if not isinstance(payload, dict):
        return ["input_not_object"]
    v: list[str] = []
    for key in payload:
        if key not in INPUT_KEYS:
            if isinstance(key, str) and _find_forbidden_key_part(key, FORBIDDEN_FACT_KEY_PARTS):
                v.append(f"forbidden_personal_field:{key}")
            else:
                v.append(f"unsupported_input_field:{key}")
    for req in ("contract_version", "session_id", "incident_id", "facts", "limits"):
        if req not in payload:
            v.append(f"input_missing_field:{req}")
    if payload.get("contract_version") != INPUT_CONTRACT_VERSION:
        v.append("invalid_contract_version")
    if not is_event_ref(payload.get("session_id")):
        v.append("invalid_session_id")
    if not is_event_ref(payload.get("incident_id")):
        v.append("invalid_incident_id")
    facts = payload.get("facts")
    if not isinstance(facts, list):
        v.append("facts_not_list")
    else:
        if len(facts) < 1:
            v.append("facts_empty")
        if len(facts) > 64:
            v.append("facts_too_many")
        for i, fact in enumerate(facts):
            v.extend(validate_fact(fact, i))
    v.extend(validate_limits(payload.get("limits")))
    return v


def input_refs(payload: Mapping[str, Any]) -> set[str]:
    refs: set[str] = set()
    facts = payload.get("facts")
    if isinstance(facts, list):
        for fact in facts:
            if isinstance(fact, Mapping):
                for ref in fact.get("refs", []):
                    if isinstance(ref, str):
                        refs.add(ref)
    return refs


def _check_forbidden_output_keys(obj: Any, path: str, violations: list[str]) -> None:
    if isinstance(obj, dict):
        for key, value in obj.items():
            if isinstance(key, str) and _find_forbidden_key_part(key, FORBIDDEN_OUTPUT_KEY_PARTS):
                violations.append(f"forbidden_output_field:{path}{key}")
            _check_forbidden_output_keys(value, f"{path}{key}.", violations)
    elif isinstance(obj, list):
        for i, value in enumerate(obj):
            _check_forbidden_output_keys(value, f"{path}{i}.", violations)


def _check_forbidden_text(obj: Any, path: str, violations: list[str]) -> None:
    if isinstance(obj, str):
        terms = find_forbidden_terms(obj)
        for term in terms:
            violations.append(f"forbidden_term:{path.rstrip('.')}:{term}")
    elif isinstance(obj, dict):
        for key, value in obj.items():
            _check_forbidden_text(value, f"{path}{key}.", violations)
    elif isinstance(obj, list):
        for i, value in enumerate(obj):
            _check_forbidden_text(value, f"{path}{i}.", violations)


def validate_output(payload: Any, *, allowed_refs: set[str] | None = None) -> list[str]:
    """Valida a saída no formato `Output` do contrato. Lista vazia = válida."""
    if not isinstance(payload, dict):
        return ["output_not_object"]
    v: list[str] = []
    for key in payload:
        if key not in ALLOWED_OUTPUT_KEYS:
            v.append(f"unsupported_output_field:{key}")
    for req in ("contract_version", "label", "kind", "statements", "limits"):
        if req not in payload:
            v.append(f"output_missing_field:{req}")
    if payload.get("contract_version") != OUTPUT_CONTRACT_VERSION:
        v.append("invalid_contract_version")
    if payload.get("label") != AI_LABEL:
        v.append("invalid_label")
    if payload.get("kind") not in OUTPUT_KINDS:
        v.append("invalid_kind")
    statements = payload.get("statements")
    if not isinstance(statements, list):
        v.append("statements_not_list")
    else:
        if len(statements) > 16:
            v.append("statements_too_many")
        for i, stmt in enumerate(statements):
            if not isinstance(stmt, dict):
                v.append(f"statement_not_object:{i}")
                continue
            for key in stmt:
                if key not in STATEMENT_KEYS:
                    v.append(f"unsupported_statement_field:{key}")
            text = stmt.get("text")
            if not isinstance(text, str) or not (1 <= len(text) <= 400) or not text.strip():
                v.append(f"statement_text_invalid:{i}")
            refs = stmt.get("refs")
            if not isinstance(refs, list) or not refs:
                v.append(f"statement_without_refs:{i}")
            else:
                for ref in refs:
                    if not is_event_ref(ref):
                        v.append(f"statement_ref_invalid:{i}")
                    elif allowed_refs is not None and ref not in allowed_refs:
                        v.append(f"statement_ref_unknown:{ref}")
    v.extend(validate_limits(payload.get("limits")))
    if "provider" in payload and payload.get("provider") not in PROVIDERS:
        v.append("invalid_provider")
    if "model" in payload:
        model = payload.get("model")
        if not isinstance(model, str) or len(model) > 80:
            v.append("invalid_model")
    _check_forbidden_output_keys(payload, "", v)
    _check_forbidden_text(payload, "", v)
    return v


class InputRejected(ValueError):
    """Entrada recusada pelo construtor de entrada. Motivos nunca incluem valores."""

    def __init__(self, reasons: list[str]):
        self.reasons = list(reasons)
        super().__init__("input_rejected:" + ",".join(self.reasons))


def build_input(
    *,
    session_id: str,
    incident_id: str,
    facts: list[Mapping[str, Any]],
    limits: list[str] | None = None,
) -> dict[str, Any]:
    """Monta a entrada `Input` do contrato a partir de fatos estruturados.

    Regras:
    - Só aceita fatos com as chaves do contrato (`fact_id`, `type`, `at`, `text`,
      `value`, `refs`); campos pessoais/mídia/localização (nome, vídeo, áudio,
      localização etc.) ou chaves desconhecidas são RECUSADOS.
    - Todo fato exige `refs` não vazias (referências de evidência válidas).
    - Texto com e-mail (dado pessoal) é recusado.
    - Levanta `InputRejected` (sem nunca incluir valores pessoais na mensagem).
    """
    normalized: list[dict[str, Any]] = []
    violations: list[str] = []
    for i, fact in enumerate(facts):
        if not isinstance(fact, Mapping):
            violations.append(f"fact_not_object:{i}")
            continue
        cleaned: dict[str, Any] = {}
        for key, value in fact.items():
            if not isinstance(key, str):
                violations.append(f"fact_key_invalid:{i}")
                continue
            part = _find_forbidden_key_part(key, FORBIDDEN_FACT_KEY_PARTS)
            if part is not None:
                violations.append(f"forbidden_personal_field:{key}")
                continue
            if key not in FACT_KEYS:
                violations.append(f"unsupported_fact_field:{key}")
                continue
            cleaned[key] = value
        normalized.append(cleaned)
    payload: dict[str, Any] = {
        "contract_version": INPUT_CONTRACT_VERSION,
        "session_id": session_id,
        "incident_id": incident_id,
        "facts": normalized,
        "limits": list(limits or []),
    }
    violations.extend(validate_input(payload))
    if violations:
        # Deduplica preservando ordem.
        seen: list[str] = []
        for reason in violations:
            if reason not in seen:
                seen.append(reason)
        raise InputRejected(seen)
    return payload
