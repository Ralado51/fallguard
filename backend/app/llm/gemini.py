"""Transporte HTTP mínimo para Gemini (stdlib apenas: urllib).

- A chave vai SOMENTE no cabeçalho `x-goog-api-key` (nunca na URL, log ou exceção).
- Exceções levantadas são genéricas (`TransportError`), sem corpo de resposta, URL ou chave.
- O transporte é injetável no serviço: testes usam um provedor falso (mock de contrato) e
  NUNCA fazem chamada de rede real.
"""

from __future__ import annotations

import json
import socket
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Protocol

GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models"


class TransportError(Exception):
    """Falha genérica de transporte. A mensagem nunca contém chave nem URL."""


class TransportTimeout(TransportError):
    """Tempo limite esgotado no transporte."""


class Transport(Protocol):
    def generate(
        self,
        *,
        model: str,
        api_key: str,
        input_payload: dict[str, Any],
        timeout_s: float,
    ) -> dict[str, Any]: ...


def build_prompt(input_payload: dict[str, Any]) -> str:
    """Prompt restrito a fatos estruturados já validados pelo contrato de entrada."""
    facts_json = json.dumps(input_payload, ensure_ascii=False, sort_keys=True)
    return (
        "Você resume fatos estruturados de um incidente do FallGuard para contexto ao usuário.\n"
        "Regras obrigatórias:\n"
        "- Responda SOMENTE com um objeto JSON, sem markdown.\n"
        "- Campos: contract_version=\"llm-summary-output-v1\", label=\"gerado por IA\", "
        "kind=\"AI_GENERATED\", statements=[{text, refs}], limits=[string].\n"
        "- Cada afirmação deve citar refs existentes na entrada; não invente fatos.\n"
        "- Não dê diagnóstico, prescrição, tratamento, recomendação clínica, classificação de "
        "risco, nem ações de alerta/incidente.\n"
        "- Não invente localização, nome, vídeo ou áudio.\n"
        "Entrada (JSON):\n"
        f"{facts_json}"
    )


def _extract_text(response: Any) -> str:
    try:
        return str(response["candidates"][0]["content"]["parts"][0]["text"])
    except (KeyError, IndexError, TypeError):
        raise TransportError("invalid_provider_response") from None


def _parse_json_text(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()
    try:
        parsed = json.loads(cleaned)
    except ValueError:
        raise TransportError("invalid_provider_json") from None
    if not isinstance(parsed, dict):
        raise TransportError("invalid_provider_json")
    return parsed


class GeminiTransport:
    """Chamada HTTPS real ao Gemini. Só usado quando a flag está ligada e há chave."""

    name = "gemini"

    def generate(
        self,
        *,
        model: str,
        api_key: str,
        input_payload: dict[str, Any],
        timeout_s: float,
    ) -> dict[str, Any]:
        if not api_key:
            raise TransportError("missing_key")
        url = f"{GEMINI_ENDPOINT}/{urllib.parse.quote(model, safe='')}:generateContent"
        body = {
            "contents": [{"role": "user", "parts": [{"text": build_prompt(input_payload)}]}],
            "generationConfig": {"temperature": 0, "responseMimeType": "application/json"},
        }
        request = urllib.request.Request(
            url,
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout_s) as resp:  # noqa: S310 — URL fixa HTTPS
                raw = resp.read()
        except urllib.error.HTTPError as exc:
            code = getattr(exc, "code", None)
            raise TransportError(f"http_error:{code}") from None
        except (TimeoutError, socket.timeout):
            raise TransportTimeout("timeout") from None
        except urllib.error.URLError as exc:
            reason = getattr(exc, "reason", None)
            if isinstance(reason, (TimeoutError, socket.timeout)):
                raise TransportTimeout("timeout") from None
            raise TransportError("network_error") from None
        except TransportError:
            raise
        except Exception:  # noqa: BLE001 — nunca vazar detalhe/chave para o chamador
            raise TransportError("transport_error") from None
        try:
            response = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            raise TransportError("invalid_provider_json") from None
        return _parse_json_text(_extract_text(response))
