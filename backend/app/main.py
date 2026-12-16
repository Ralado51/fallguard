"""FallGuard backend — single FastAPI app (skeleton).

Only the service root exists for now (G0). Evidence ingestion, coverage,
fusion and incident routes arrive in the vertical slice (G1) per PRD §8.5.
"""

from fastapi import FastAPI

app = FastAPI(title="FallGuard (experimental)", version="0.1.0")


@app.get("/")
def root() -> dict:
    return {
        "service": "fallguard",
        "status": "experimental-prototype",
        "mode": "TEST",  # every response is demo/test mode — PRD §10
    }


@app.get("/healthz")
def healthz() -> dict:
    return {"ok": True}
