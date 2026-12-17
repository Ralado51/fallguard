#!/usr/bin/env python3
"""Valida as fixtures do firmware contra os contratos congelados v1.2.

Fixtures SINTÉTICAS (não são captura de hardware). Usa `jsonschema` (Draft 2020-12) quando
disponível; caso contrário, sai com código 2 (não pula em silêncio).
Uso: python3 firmware/scripts/validate_fixtures.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
V12 = ROOT / "contracts" / "v1.2"
FIXTURES = ROOT / "firmware" / "fixtures"

CASES = [
    ("envelope-v2.example.json", "evidence-envelope.v2.json"),
    ("heartbeat-v2.example.json", "heartbeat.v2.json"),
]


def main() -> int:
    try:
        import jsonschema
        from referencing import Registry, Resource
        from referencing.jsonschema import DRAFT202012
    except ImportError as exc:  # falha explícita, nunca skip silencioso
        print(f"ERRO: jsonschema/referencing indisponível: {exc}", file=sys.stderr)
        return 2

    resources = []
    for path in sorted(V12.glob("*.json")):
        schema = json.loads(path.read_text(encoding="utf-8"))
        resources.append(
            (schema.get("$id", path.as_uri()), Resource.from_contents(schema, default_specification=DRAFT202012))
        )
    registry = Registry().with_resources(resources)

    failed = False
    for fixture_name, schema_name in CASES:
        schema = json.loads((V12 / schema_name).read_text(encoding="utf-8"))
        payload = json.loads((FIXTURES / fixture_name).read_text(encoding="utf-8"))
        validator = jsonschema.Draft202012Validator(schema, registry=registry)
        errors = sorted(validator.iter_errors(payload), key=lambda e: list(e.path))
        if errors:
            failed = True
            for err in errors:
                print(f"FALHA {fixture_name} vs {schema_name}: {list(err.path)}: {err.message}")
        else:
            print(f"OK {fixture_name} vs {schema_name} (jsonschema {jsonschema.__name__})")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
