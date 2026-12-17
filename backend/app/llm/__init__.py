"""Módulo LLM opcional (RF38) do FallGuard v1.2.

Isolado atrás da flag `FG_LLM_ENABLED` (desligada por padrão). O LLM está FORA do caminho
crítico: não controla nem cancela alertas, não encerra incidentes e não diagnostica. A saída
é um resumo de contexto validado pelo contrato `contracts/v1.2/llm-summary.v1.json`, sempre
rotulado "gerado por IA" (ou fallback determinístico/OMITTED em qualquer falha).
"""

from .contract import (
    AI_LABEL,
    INPUT_CONTRACT_VERSION,
    OUTPUT_CONTRACT_VERSION,
    InputRejected,
    build_input,
    input_refs,
    validate_input,
    validate_output,
)
from .gemini import GeminiTransport, Transport, TransportError, TransportTimeout
from .service import CallCounter, LlmConfig, LlmSummaryService, load_config

__all__ = [
    "AI_LABEL",
    "INPUT_CONTRACT_VERSION",
    "OUTPUT_CONTRACT_VERSION",
    "CallCounter",
    "GeminiTransport",
    "InputRejected",
    "LlmConfig",
    "LlmSummaryService",
    "Transport",
    "TransportError",
    "TransportTimeout",
    "build_input",
    "input_refs",
    "load_config",
    "validate_input",
    "validate_output",
]
