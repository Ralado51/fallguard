"""Rotas isoladas dos agentes v1.2 (montadas na integração; 404 com FG_V12_AGENTS desligada).

Não depende de banco nem de LLM. A autenticação da sessão deve ser aplicada na montagem em
main.py (integração); estas rotas não são expostas com a flag desligada.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, status
from pydantic import ValidationError

from .agents import AgentPipeline
from .flags import agents_enabled

PIPELINE = AgentPipeline()


def build_router() -> APIRouter:
    router = APIRouter(prefix="/v1/v2/agents", tags=["v1.2-agents"])

    def _require_enabled() -> None:
        if not agents_enabled():
            raise HTTPException(status.HTTP_404_NOT_FOUND, "v1.2 agents desligados (FG_V12_AGENTS=0)")

    @router.get("/status")
    def agents_status() -> dict[str, Any]:
        _require_enabled()
        return {
            "enabled": True,
            "rules": [
                "agent-bus-v1",
                "agent-device-v1",
                "agent-clock-v1",
                "agent-quality-v1",
                "agent-dedup-v1",
                "fusion-rules-v2",
                "coverage-rules-v2",
            ],
            "note": "agentes determinísticos; sem LLM e sem rede",
        }

    @router.post("/evaluate")
    def agents_evaluate(body: dict[str, Any]) -> dict[str, Any]:
        _require_enabled()
        try:
            result = PIPELINE.process(body)
        except ValidationError as exc:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                {"code": "envelope_v2_invalid", "errors": exc.errors(include_url=False, include_context=False)},
            ) from None
        return result.as_dict()

    return router
