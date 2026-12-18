"""Resumo de incidente (RF29, RF30) — DETERMINÍSTICO e SEM LLM no caminho crítico.

Regras `incident-summary-deterministic-v1`:
- O resumo é montado SOMENTE com fatos estruturados da timeline (evidências, fusão,
  transições), referências internas (`event_id` das evidências; `incident:<id>` para
  incidentes sem evidência de sensor, como o pedido manual) e limites/ausências.
- Rótulo fixo e explícito: "Resumo determinístico (não é IA)".
- Nenhuma ação, classificação, diagnóstico ou recomendação é produzida; o resumo NUNCA
  altera o incidente nem o fluxo crítico.
- Interface de provedor externo (LLM) existe apenas como contrato e fica DESLIGADA por
  padrão: sem chave, sem chamada de rede, sem dependência de biblioteca de LLM. Um provedor
  externo só poderá ser ligado pelo PO (decisão Q1 em docs/QUESTIONS_FOR_PO.md). Se um
  provedor falhar, estourar tempo ou devolver saída inválida, o resultado é o resumo
  determinístico (ou omitido, nunca um erro no fluxo crítico).
"""

from __future__ import annotations

import concurrent.futures
import os
from typing import Any, Protocol

from pydantic import BaseModel, ConfigDict, Field

from .models import Incident, TimelineEntry

SUMMARY_RULES_VERSION = "incident-summary-deterministic-v1"
SUMMARY_LABEL = "Resumo determinístico (não é IA)"

# Campos/termos proibidos: o resumo não pode virar ação, classificação ou diagnóstico.
FORBIDDEN_KEY_PARTS = (
    "action",
    "acao",
    "ação",
    "recommend",
    "recomend",
    "diagnos",
    "diagnóst",
    "diagnost",
    "classif",
    "severity",
    "triage",
    "treatment",
    "tratamento",
    "prescri",
    "emergency",
    "emergência",
    "dispatch",
    "decision",
    "conclusion",
    "conclus",
    "risk_level",
)
FORBIDDEN_TEXT_PARTS = (
    "diagnóstico",
    "diagnostico",
    "diagnosis",
    "classificação",
    "classificacao",
    "classification",
    "recomend",
    "recommend",
    "prescri",
    "prescrib",
    "tratamento",
    "treatment",
    "prognóstico",
    "prognosis",
    "emergência",
    "emergency",
    "acionar",
    "dispatch",
    "deve ",
    "should ",
    "risco de queda",
    "fall risk",
)

ALLOWED_TOP_KEYS = {
    "summary_version",
    "rules_version",
    "kind",
    "label",
    "incident_id",
    "provider",
    "facts",
    "limits",
}
ALLOWED_FACT_KEYS = {"text", "refs"}


class SummaryFact(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str
    refs: list[str] = Field(min_length=1)


class IncidentSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")
    summary_version: str = "1.0"
    rules_version: str = SUMMARY_RULES_VERSION
    kind: str  # "DETERMINISTIC" | "OMITTED"
    label: str = SUMMARY_LABEL
    incident_id: str
    provider: str
    facts: list[SummaryFact] = Field(default_factory=list)
    limits: list[str] = Field(default_factory=list)


class SummaryProvider(Protocol):
    """Contrato de provedor de resumo. Provedores externos ficam desligados por padrão."""

    name: str
    enabled: bool

    def summarize(self, incident: Incident, timeline: list[TimelineEntry]) -> dict[str, Any] | None: ...


class DisabledSummaryProvider:
    """Padrão: nenhum provedor externo. Sem chave, sem rede, sem LLM."""

    name = "disabled"
    enabled = False

    def summarize(self, incident: Incident, timeline: list[TimelineEntry]) -> dict[str, Any] | None:
        return None


def allowed_refs(incident: Incident, timeline: list[TimelineEntry]) -> set[str]:
    refs = {e.evidence.event_id for e in timeline if e.type == "EVIDENCE" and e.evidence is not None}
    refs.update(
        e.v2_evidence.event_id for e in timeline if e.type == "V2_EVIDENCE" and e.v2_evidence is not None
    )
    refs.update(incident.source_event_ids)
    refs.add(f"incident:{incident.incident_id}")
    return refs


def _check_forbidden(obj: Any, path: str, violations: list[str]) -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            low = str(k).lower()
            if any(part in low for part in FORBIDDEN_KEY_PARTS):
                violations.append(f"forbidden_field:{path}{k}")
            _check_forbidden(v, f"{path}{k}.", violations)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            _check_forbidden(v, f"{path}{i}.", violations)
    elif isinstance(obj, str):
        low = obj.lower()
        if any(part in low for part in FORBIDDEN_TEXT_PARTS):
            violations.append(f"forbidden_claim:{path.rstrip('.')}")


def validate_summary_output(payload: Any, *, allowed: set[str]) -> list[str]:
    """Valida a saída de um provedor/resumo.

    Rejeita: campo não suportado, afirmação sem referência de evidência (ou referência
    desconhecida), e qualquer ação/classificação/diagnóstico (campo ou texto).
    """
    v: list[str] = []
    if not isinstance(payload, dict):
        return ["not_an_object"]
    for k in payload:
        if k not in ALLOWED_TOP_KEYS:
            v.append(f"unsupported_field:{k}")
    if payload.get("label") != SUMMARY_LABEL:
        v.append("invalid_label")
    if payload.get("kind") not in {"DETERMINISTIC", "OMITTED"}:
        v.append("invalid_kind")
    facts = payload.get("facts")
    if not isinstance(facts, list):
        v.append("facts_not_list")
    else:
        for i, fact in enumerate(facts):
            if not isinstance(fact, dict):
                v.append(f"fact_not_object:{i}")
                continue
            for k in fact:
                if k not in ALLOWED_FACT_KEYS:
                    v.append(f"unsupported_fact_field:{k}")
            text = fact.get("text")
            if not isinstance(text, str) or not text.strip():
                v.append(f"fact_text_missing:{i}")
            refs = fact.get("refs")
            if not isinstance(refs, list) or not refs:
                v.append(f"claim_without_evidence_ref:{i}")
            else:
                for ref in refs:
                    if not isinstance(ref, str) or ref not in allowed:
                        v.append(f"unknown_evidence_ref:{ref}")
    limits = payload.get("limits")
    if not isinstance(limits, list) or any(not isinstance(x, str) or not x.strip() for x in limits):
        v.append("limits_invalid")
    _check_forbidden(payload, "", v)
    return v


def normalize_summary_lang(value: str | None) -> str:
    """Idioma do texto do resumo: 'en' ou 'pt-BR' (padrão pt-BR = v1.1 inalterada)."""
    if value:
        first = value.split(",")[0].strip().lower()
        if first.startswith("en"):
            return "en"
    return "pt-BR"


def _fmt_status(value: str | None, lang: str = "pt-BR") -> str:
    if value:
        return value
    return "start" if lang == "en" else "início"


def build_deterministic_summary(
    incident: Incident, timeline: list[TimelineEntry], lang: str = "pt-BR"
) -> IncidentSummary:
    """Monta o resumo só a partir de fatos estruturados da timeline (função pura).

    `lang` = 'en' gera fatos/limites em inglês; qualquer outro valor mantém pt-BR
    (comportamento idêntico à v1.1). O payload e o rótulo não mudam.
    """
    en = normalize_summary_lang(lang) == "en"
    facts: list[SummaryFact] = []
    seen_event_ids: list[str] = []
    sources: set[str] = set()
    input_modes: set[str] = set()
    divergent = False

    for entry in timeline:
        if entry.type == "EVIDENCE" and entry.evidence is not None:
            ev = entry.evidence
            seen_event_ids.append(ev.event_id)
            sources.add(ev.source)
            input_modes.add(ev.input_mode)
            if en:
                text = (
                    f"{ev.source} evidence of kind {ev.kind} in {ev.input_mode} mode, source {ev.source_id}, "
                    f"detector {ev.detector_version}, quality {ev.quality.state}"
                )
                if ev.quality.reasons:
                    text += f" ({', '.join(ev.quality.reasons)})"
                text += f"; received with delay of {ev.delay_s:g} s, ordering {ev.ordering}."
            else:
                text = (
                    f"Evidência {ev.source} do tipo {ev.kind} em modo {ev.input_mode}, fonte {ev.source_id}, "
                    f"detector {ev.detector_version}, qualidade {ev.quality.state}"
                )
                if ev.quality.reasons:
                    text += f" ({', '.join(ev.quality.reasons)})"
                text += f"; recebida com atraso de {ev.delay_s:g} s, ordem {ev.ordering}."
            facts.append(SummaryFact(text=text, refs=[ev.event_id]))
        elif entry.type == "V2_EVIDENCE" and entry.v2_evidence is not None:
            v2 = entry.v2_evidence
            seen_event_ids.append(v2.event_id)
            sources.add(v2.source)
            input_modes.add(v2.input_mode)
            if en:
                text = (
                    f"v2 {v2.source} evidence of kind {v2.kind} in {v2.input_mode} mode, "
                    f"source {v2.source_id}, device {v2.device_id} ({v2.device_kind}) "
                    f"at position {v2.body_position}, quality {v2.quality_state}."
                )
            else:
                text = (
                    f"Evidência v2 {v2.source} do tipo {v2.kind} em modo {v2.input_mode}, "
                    f"fonte {v2.source_id}, dispositivo {v2.device_id} ({v2.device_kind}) "
                    f"na posição {v2.body_position}, qualidade {v2.quality_state}."
                )
            facts.append(SummaryFact(text=text, refs=[v2.event_id]))
        elif entry.type == "FUSION":
            if "fusion:divergent_signal" in entry.reasons:
                divergent = True
            refs = list(seen_event_ids) or list(incident.source_event_ids)
            if refs:
                reasons = ", ".join(entry.reasons)
                text = (
                    f"Late fusion by rule {entry.rule_version}: {reasons}."
                    if en
                    else f"Fusão tardia pela regra {entry.rule_version}: {reasons}."
                )
                facts.append(SummaryFact(text=text, refs=refs))
        elif entry.type == "TRANSITION":
            refs = list(seen_event_ids) or list(incident.source_event_ids)
            if refs:
                reasons = ", ".join(entry.reasons) or ("none" if en else "nenhum")
                if en:
                    text = (
                        f"Transition from {_fmt_status(entry.from_status, 'en')} to {entry.to_status} "
                        f"by {entry.actor_type}, rule {entry.rule_version}, reasons: {reasons}."
                    )
                else:
                    text = (
                        f"Transição de {_fmt_status(entry.from_status)} para {entry.to_status} "
                        f"por {entry.actor_type}, regra {entry.rule_version}, motivos: {reasons}."
                    )
                facts.append(SummaryFact(text=text, refs=refs))
            else:
                # Pedido manual: sem evidência de sensor; referência interna ao próprio incidente.
                reasons = ", ".join(entry.reasons) or ("none" if en else "nenhum")
                if en:
                    text = (
                        f"Manual help request recorded by {entry.actor_type}; state "
                        f"{entry.to_status}, rule {entry.rule_version}, reasons: {reasons}."
                    )
                else:
                    text = (
                        f"Pedido manual de ajuda registrado por {entry.actor_type}; estado "
                        f"{entry.to_status}, regra {entry.rule_version}, motivos: {reasons}."
                    )
                facts.append(SummaryFact(text=text, refs=[f"incident:{incident.incident_id}"]))

    limits: list[str] = []
    if not sources:
        limits.append(
            "No sensor evidence recorded in this incident (manual request)."
            if en
            else "Nenhuma evidência de sensor registrada neste incidente (pedido manual)."
        )
    else:
        for modality in ("VISION", "IMU"):
            if modality not in sources:
                limits.append(
                    f"No {modality} evidence in this incident; absence of signal is not normality."
                    if en
                    else f"Sem evidência de {modality} neste incidente; ausência de sinal não é normalidade."
                )
    if incident.coverage_snapshot:
        non_available = [
            f"{m}={state}" for m, state in sorted(incident.coverage_snapshot.items()) if state != "AVAILABLE"
        ]
        if non_available:
            limits.append(
                (
                    "Coverage at creation time unavailable in: "
                    + ", ".join(non_available)
                    + " (absence of signal is not safety)."
                )
                if en
                else (
                    "Cobertura no momento da criação não disponível em: "
                    + ", ".join(non_available)
                    + " (ausência de sinal não é segurança)."
                )
            )
    else:
        limits.append(
            "No coverage snapshot at creation time."
            if en
            else "Sem snapshot de cobertura no momento da criação."
        )
    if divergent:
        limits.append(
            "Divergent signal recorded; incident kept open (RF10)."
            if en
            else "Sinal divergente registrado; incidente mantido aberto (RF10)."
        )
    if input_modes:
        limits.append(
            (
                "Input modes present: "
                + ", ".join(sorted(input_modes))
                + "; synthetic or replay data is not human validation."
            )
            if en
            else (
                "Modos de entrada presentes: "
                + ", ".join(sorted(input_modes))
                + "; dados sintéticos ou replay não são validação em humanos."
            )
        )
    limits.append(
        "Summary generated by deterministic rules from the timeline; it is not AI and does not change the incident."
        if en
        else "Resumo gerado por regras determinísticas a partir da timeline; não é IA e não altera o incidente."
    )

    return IncidentSummary(
        kind="DETERMINISTIC",
        incident_id=incident.incident_id,
        provider="deterministic",
        facts=facts,
        limits=limits,
    )


def omitted_summary(incident: Incident, reason: str, lang: str = "pt-BR") -> IncidentSummary:
    en = normalize_summary_lang(lang) == "en"
    return IncidentSummary(
        kind="OMITTED",
        incident_id=incident.incident_id,
        provider="omitted",
        facts=[],
        limits=[f"Summary omitted: {reason}." if en else f"Resumo omitido: {reason}."],
    )


def default_provider() -> SummaryProvider:
    """Sempre o provedor desligado: nenhum LLM é chamado no caminho crítico."""
    return DisabledSummaryProvider()


def external_provider_configured() -> bool:
    """Só nomes de configuração; nenhum provedor externo real existe hoje."""
    return os.environ.get("FG_SUMMARY_PROVIDER", "disabled").strip().lower() not in {"", "disabled", "none", "deterministic"}


def produce_summary(
    incident: Incident,
    timeline: list[TimelineEntry],
    *,
    provider: SummaryProvider | None = None,
    timeout_s: float = 2.0,
    lang: str = "pt-BR",
) -> IncidentSummary:
    """Resumo do incidente. Nunca levanta exceção para o chamador do fluxo crítico.

    1. Se houver provedor habilitado, tenta com limite de tempo; a saída é validada
       (campo não suportado, afirmação sem referência, ação/classificação/diagnóstico →
       rejeitada).
    2. Em qualquer falha, timeout, saída inválida ou provedor desligado → resumo
       determinístico.
    3. Se nem o determinístico puder ser montado → resumo OMITIDO.
    """
    allowed = allowed_refs(incident, timeline)
    active = provider if provider is not None else default_provider()
    if getattr(active, "enabled", False):
        ex = concurrent.futures.ThreadPoolExecutor(max_workers=1)
        try:
            fut = ex.submit(active.summarize, incident, timeline)
            out = fut.result(timeout=timeout_s)
            if out is not None:
                violations = validate_summary_output(out, allowed=allowed)
                if not violations:
                    # O provedor só pode devolver resumo determinístico validado; o rótulo
                    # continua sendo o determinístico e o incidente não é alterado.
                    return IncidentSummary.model_validate(out)
        except Exception:  # noqa: BLE001 — fallback obrigatório (inclui TimeoutError)
            pass
        finally:
            # Timeout não espera o provedor lento terminar (não bloqueia o fluxo crítico).
            ex.shutdown(wait=False, cancel_futures=True)
    try:
        summary = build_deterministic_summary(incident, timeline, lang=lang)
        violations = validate_summary_output(summary.model_dump(), allowed=allowed)
        if violations:
            return omitted_summary(incident, "saida_deterministica_invalida", lang=lang)
        return summary
    except Exception:  # noqa: BLE001 — resumo nunca derruba o fluxo crítico
        return omitted_summary(incident, "resumo_indisponivel", lang=lang)
