"""Compatibilidade: a validação semântica e as especificações dos detectores vivem em
`detection.py` (módulo de detecção da arquitetura do PRD §8). Este módulo reexporta a
interface antiga para não quebrar imports existentes.
"""

from .detection import (  # noqa: F401
    DETECTORS,
    IMU_DETECTORS,
    KIND_SOURCES,
    VALIDATION_VERSION,
    DetectorSpec,
    ImuSpec,
    validate_semantics,
)
