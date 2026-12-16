"""RF26: benchmark mínimo e reprodutível sobre fixtures SINTÉTICAS."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from app.benchmark import SCENARIOS_FILE, run_benchmark


def test_benchmark_is_deterministic_and_labeled_synthetic():
    a = run_benchmark()
    b = run_benchmark()
    # Reprocesso idêntico (commit/ambiente iguais na mesma execução).
    assert a == b
    assert a["input_mode"] == "SYNTHETIC"
    assert a["dataset"]["label"] == "SYNTHETIC"
    assert a["dataset"]["sha256"] == __import__("hashlib").sha256(SCENARIOS_FILE.read_bytes()).hexdigest()
    assert "SYNTHETIC" in a["limitations"][0]
    assert a["reproduce"]["command"] == "cd backend && uv run python -m app.benchmark"
    assert a["reproduce"]["manifest_ref"].startswith("manifest:synthetic-benchmark-scenarios-v1@sha256:")
    assert a["config"]["seed"] == 0
    assert a["latency"]["status"] == "not_measured"


def test_benchmark_metrics_are_derived_from_counts():
    report = run_benchmark()
    scen = json.loads(SCENARIOS_FILE.read_text())["scenarios"]
    falls = sum(1 for s in scen if s["label"] == "FALL")
    adls = sum(1 for s in scen if s["label"] == "ADL")
    assert report["denominators"] == {"FALL": falls, "ADL": adls, "total": len(scen)}
    for name, d in report["detectors"].items():
        # Denominadores fecham: todo cenário cai em exatamente uma célula da matriz.
        assert d["tp"] + d["fn"] == falls, name
        assert d["fp"] + d["tn"] == adls, name
        assert d["denominators"] == {"FALL": falls, "ADL": adls}
        tp, fp, fn = d["tp"], d["fp"], d["fn"]
        if tp + fp:
            assert d["precision"] == round(tp / (tp + fp), 4)
        else:
            assert d["precision"] is None
        if tp + fn:
            assert d["recall"] == round(tp / (tp + fn), 4)
        else:
            assert d["recall"] is None
        # Erros registrados batem com FN/FP.
        errs = [e for e in report["errors"] if e["detector"] == name]
        assert sum(1 for e in errs if e["type"] == "FN") == fn
        assert sum(1 for e in errs if e["type"] == "FP") == fp


def test_benchmark_has_no_fabricated_zero_denominator():
    report = run_benchmark()
    assert report["denominators"]["FALL"] > 0 and report["denominators"]["ADL"] > 0
    for d in report["detectors"].values():
        assert d["precision"] is not None and d["recall"] is not None and d["f1"] is not None


def test_benchmark_route_returns_report_without_auth(client: TestClient):
    r = client.get("/v1/benchmark")
    assert r.status_code == 200
    body = r.json()
    assert body["input_mode"] == "SYNTHETIC"
    assert set(body["detectors"]) == {"VISION", "IMU", "FUSION"}


def test_benchmark_cli_writes_json(tmp_path: Path):
    out = tmp_path / "bench.json"
    r = subprocess.run(
        ["uv", "run", "python", "-m", "app.benchmark", str(out)],
        cwd=Path(__file__).resolve().parents[1],
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert r.returncode == 0, r.stderr
    assert json.loads(out.read_text())["benchmark_version"] == "benchmark-v1"
