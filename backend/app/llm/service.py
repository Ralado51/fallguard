"""Serviço do resumo LLM opcional (RF38) — fora do caminho crítico de segurança.

- Flag `FG_LLM_ENABLED` DESLIGADA por padrão: sem rede, sem leitura de chave, devolve
  fallback determinístico (ou OMITTED).
- Chave SOMENTE de `GEMINI_API_KEY` no servidor; nunca logada, nunca em exceção, nunca em
  repr/str, nunca gravada em arquivo.
- Modelo de `FG_LLM_MODEL` (padrão `gemini-2.5-flash`), timeout de `FG_LLM_TIMEOUT_S`
  (padrão 3.0 s), tetos de chamadas por sessão/dia de `FG_LLM_MAX_PER_SESSION` (padrão 1)
  e `FG_LLM_MAX_PER_DAY` (padrão 20) — contadores apenas (nenhum valor de custo inventado),
  em memória, com relógio injetável.
- LLM está FORA do caminho crítico: não controla, não cancela alertas, não encerra
  incidentes e não diagnostica. Este módulo não importa nem chama `incidents`, `alerts`,
  `summary`, `store` ou `main`; a saída é um texto de contexto validado e nada mais.
- Qualquer falha (entrada inválida, chave ausente, teto atingido, timeout, erro HTTP,
  saída inválida) cai em fallback determinístico (`DETERMINISTIC_FALLBACK`) ou `OMITTED`,
  nunca levanta exceção para o chamador.
- Rótulo fixo do contrato: `"gerado por IA"` (constante `AI_LABEL`).
"""

from __future__ import annotations

import concurrent.futures
import os
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Mapping

from .contract import (
    AI_LABEL,
    OUTPUT_CONTRACT_VERSION,
    InputRejected,
    build_input,
    input_refs,
    validate_output,
)
from .gemini import GeminiTransport, Transport, TransportError, TransportTimeout

DEFAULT_MODEL = "gemini-2.5-flash"
DEFAULT_TIMEOUT_S = 3.0
DEFAULT_MAX_PER_SESSION = 1
DEFAULT_MAX_PER_DAY = 20

DATA_POLICY_LIMIT = (
    "Entrada limitada a fatos estruturados de sessão de demonstração com referências de "
    "evidência; sem nome, vídeo, áudio ou localização. Texto gerado por IA fora do caminho "
    "crítico: não altera incidente nem alerta."
)


def _env_bool(value: str | None) -> bool:
    if value is None:
        return False
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def _env_float(value: str | None, default: float) -> float:
    try:
        parsed = float(str(value).strip()) if value is not None else default
    except (TypeError, ValueError):
        return default
    if parsed <= 0 or parsed != parsed or parsed == float("inf"):
        return default
    return parsed


def _env_int(value: str | None, default: int) -> int:
    try:
        parsed = int(str(value).strip()) if value is not None else default
    except (TypeError, ValueError):
        return default
    return parsed if parsed >= 0 else default


@dataclass(frozen=True)
class LlmConfig:
    """Configuração do serviço. `api_key` nunca aparece em repr/str."""

    enabled: bool = False
    model: str = DEFAULT_MODEL
    timeout_s: float = DEFAULT_TIMEOUT_S
    max_per_session: int = DEFAULT_MAX_PER_SESSION
    max_per_day: int = DEFAULT_MAX_PER_DAY
    api_key: str | None = field(default=None, repr=False)

    def __repr__(self) -> str:
        return (
            f"LlmConfig(enabled={self.enabled!r}, model={self.model!r}, "
            f"timeout_s={self.timeout_s!r}, max_per_session={self.max_per_session!r}, "
            f"max_per_day={self.max_per_day!r}, api_key={'***' if self.api_key else None})"
        )

    __str__ = __repr__


def load_config(env: Mapping[str, str] | None = None) -> LlmConfig:
    """Lê a configuração do ambiente. Com a flag desligada, NÃO lê `GEMINI_API_KEY`."""
    source = os.environ if env is None else env
    enabled = _env_bool(source.get("FG_LLM_ENABLED"))
    model = str(source.get("FG_LLM_MODEL", DEFAULT_MODEL) or "").strip() or DEFAULT_MODEL
    timeout_s = _env_float(source.get("FG_LLM_TIMEOUT_S"), DEFAULT_TIMEOUT_S)
    max_per_session = _env_int(source.get("FG_LLM_MAX_PER_SESSION"), DEFAULT_MAX_PER_SESSION)
    max_per_day = _env_int(source.get("FG_LLM_MAX_PER_DAY"), DEFAULT_MAX_PER_DAY)
    api_key: str | None = None
    if enabled:
        raw = source.get("GEMINI_API_KEY")
        if isinstance(raw, str) and raw.strip():
            api_key = raw.strip()
    return LlmConfig(
        enabled=enabled,
        model=model,
        timeout_s=timeout_s,
        max_per_session=max_per_session,
        max_per_day=max_per_day,
        api_key=api_key,
    )


class CallCounter:
    """Tetos de chamadas em memória por sessão e por dia (contagens, sem custo inventado)."""

    def __init__(self, max_per_session: int, max_per_day: int):
        self._max_per_session = max(0, int(max_per_session))
        self._max_per_day = max(0, int(max_per_day))
        self._lock = threading.Lock()
        self._session_counts: dict[str, int] = {}
        self._day_counts: dict[str, int] = {}

    @staticmethod
    def _day_key(now: datetime) -> str:
        if now.tzinfo is not None:
            now = now.astimezone(timezone.utc)
        return now.date().isoformat()

    def try_consume(self, session_id: str, now: datetime) -> str | None:
        """Consome uma chamada se os tetos permitirem; devolve motivo de recusa ou None."""
        day = self._day_key(now)
        with self._lock:
            if self._session_counts.get(session_id, 0) >= self._max_per_session:
                return "session_cap"
            if self._day_counts.get(day, 0) >= self._max_per_day:
                return "day_cap"
            self._session_counts[session_id] = self._session_counts.get(session_id, 0) + 1
            self._day_counts[day] = self._day_counts.get(day, 0) + 1
        return None


def _safe_limits(limits: list[str]) -> list[str]:
    out: list[str] = []
    for item in limits:
        if isinstance(item, str) and item.strip():
            out.append(item[:280])
        if len(out) >= 16:
            break
    return out


def _deterministic_statements(payload: Mapping[str, Any]) -> list[dict[str, Any]]:
    statements: list[dict[str, Any]] = []
    facts = payload.get("facts")
    if not isinstance(facts, list):
        return statements
    for fact in facts[:16]:
        if not isinstance(fact, Mapping):
            continue
        refs = [r for r in fact.get("refs", []) if isinstance(r, str)]
        if not refs:
            continue
        text = fact.get("text")
        if not isinstance(text, str) or not text.strip():
            text = f"Fato {fact.get('fact_id')} do tipo {fact.get('type')}."
        statements.append({"text": text[:400], "refs": refs})
    return statements


class LlmSummaryService:
    """Serviço de resumo de contexto opcional. Nunca levanta exceção em `summarize`."""

    def __init__(
        self,
        config: LlmConfig | None = None,
        *,
        transport: Transport | None = None,
        clock: Callable[[], datetime] | None = None,
        counter: Any | None = None,
    ):
        self.config = config if config is not None else load_config()
        self._transport: Transport = transport if transport is not None else GeminiTransport()
        self._clock: Callable[[], datetime] = clock or (lambda: datetime.now(timezone.utc))
        # v1.2: em produção o contador pode ser persistido em PostgreSQL (PgLlmCallCounter);
        # sem banco (ou nos testes) permanece em memória do processo.
        self._counter = (
            counter
            if counter is not None
            else CallCounter(self.config.max_per_session, self.config.max_per_day)
        )

    def __repr__(self) -> str:
        return f"LlmSummaryService(config={self.config!r}, transport={type(self._transport).__name__})"

    def summarize(
        self,
        *,
        session_id: str,
        incident_id: str,
        facts: list[Mapping[str, Any]],
        limits: list[str] | None = None,
    ) -> dict[str, Any]:
        """Gera (ou não) o resumo de contexto. Sempre devolve um `Output` válido do contrato."""
        payload: dict[str, Any] | None = None
        try:
            input_limits = list(limits or [])
            if DATA_POLICY_LIMIT not in input_limits:
                input_limits.append(DATA_POLICY_LIMIT)
            payload = build_input(
                session_id=session_id,
                incident_id=incident_id,
                facts=list(facts),
                limits=input_limits,
            )
            if not self.config.enabled:
                return self._fallback(payload, "llm_desligado")
            if not self.config.api_key:
                return self._fallback(payload, "chave_ausente")
            denial = self._counter.try_consume(session_id, self._clock())
            if denial is not None:
                return self._fallback(payload, f"limite_{denial}")
            raw = self._call_transport(payload)
            candidate, violations = self._prepare_ai_output(raw, payload)
            if violations:
                return self._fallback(payload, "saida_invalida")
            return candidate
        except InputRejected as exc:
            # Motivos são só nomes de campo/códigos — nunca valores pessoais.
            reason = "entrada_rejeitada"
            if exc.reasons:
                reason += ":" + exc.reasons[0][:80]
            return self._omitted(payload, reason)
        except TransportTimeout:
            return self._fallback(payload, "timeout")
        except TransportError:
            return self._fallback(payload, "falha_provedor")
        except Exception:  # noqa: BLE001 — resumo nunca derruba o chamador
            return self._fallback(payload, "erro_interno")

    def _call_transport(self, payload: dict[str, Any]) -> Any:
        api_key = self.config.api_key
        assert api_key is not None
        executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
        try:
            future = executor.submit(
                self._transport.generate,
                model=self.config.model,
                api_key=api_key,
                input_payload=payload,
                timeout_s=self.config.timeout_s,
            )
            try:
                return future.result(timeout=self.config.timeout_s)
            except concurrent.futures.TimeoutError:
                raise TransportTimeout("timeout") from None
        finally:
            # Timeout não espera o transporte lento terminar.
            executor.shutdown(wait=False, cancel_futures=True)

    def _prepare_ai_output(
        self, raw: Any, payload: Mapping[str, Any]
    ) -> tuple[dict[str, Any] | None, list[str]]:
        if not isinstance(raw, dict):
            return None, ["output_not_object"]
        allowed = {
            "contract_version",
            "label",
            "kind",
            "statements",
            "limits",
            "provider",
            "model",
        }
        violations: list[str] = []
        for key in raw:
            if key not in allowed:
                violations.append(f"unsupported_output_field:{key}")
        if violations:
            return None, violations
        if raw.get("kind") != "AI_GENERATED":
            return None, ["invalid_kind"]
        candidate = {
            k: v for k, v in raw.items() if k not in ("provider", "model")
        }
        # Provedor/modelo são definidos pelo servidor, nunca pelo texto do modelo.
        candidate["provider"] = "gemini"
        candidate["model"] = self.config.model
        violations = validate_output(candidate, allowed_refs=input_refs(payload))
        if violations:
            return None, violations
        return candidate, []

    def _fallback(self, payload: Mapping[str, Any] | None, reason: str) -> dict[str, Any]:
        try:
            if payload is None:
                return self._omitted(None, reason)
            limits = _safe_limits(list(payload.get("limits", [])))
            note = f"Fallback determinístico ({reason}); não é texto gerado por IA."
            if note not in limits:
                limits = _safe_limits(limits + [note])
            statements = _deterministic_statements(payload)
            out = {
                "contract_version": OUTPUT_CONTRACT_VERSION,
                "label": AI_LABEL,
                "kind": "DETERMINISTIC_FALLBACK",
                "statements": statements,
                "limits": limits,
                "provider": "deterministic",
            }
            violations = validate_output(out, allowed_refs=input_refs(payload))
            if violations:
                return self._omitted(payload, reason)
            return out
        except Exception:  # noqa: BLE001
            return self._omitted(None, reason)

    def _omitted(self, payload: Mapping[str, Any] | None, reason: str) -> dict[str, Any]:
        limits: list[str] = []
        if payload is not None:
            limits = _safe_limits(list(payload.get("limits", [])))
        note = f"Resumo omitido ({reason})."[:280]
        limits = _safe_limits(limits + [note])
        if not limits:
            limits = [note]
        return {
            "contract_version": OUTPUT_CONTRACT_VERSION,
            "label": AI_LABEL,
            "kind": "OMITTED",
            "statements": [],
            "limits": limits,
            "provider": "none",
        }
