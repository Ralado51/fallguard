"""FG_NOINDEX (padrão 0) e robots.txt: v1.1 inalterada por padrão; noindex só com flag."""
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "deploy/docker-entrypoint.d/40-fg-noindex.sh"


def _run(tmp_path, value):
    out = tmp_path / "fg-noindex.inc"
    env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "FG_NOINDEX_FILE": str(out)}
    if value is not None:
        env["FG_NOINDEX"] = value
    subprocess.run(["sh", str(SCRIPT)], env=env, check=True)
    return out.read_text()


def test_noindex_default_off_produces_empty_include(tmp_path):
    assert _run(tmp_path, None) == ""
    assert _run(tmp_path, "0") == ""


def test_noindex_flag_on_adds_header(tmp_path):
    text = _run(tmp_path, "1")
    assert 'add_header X-Robots-Tag "noindex, nofollow" always;' in text


def test_nginx_includes_conditional_noindex_inside_server_block():
    nginx = (ROOT / "deploy/nginx.conf").read_text()
    assert "include /etc/nginx/fg-noindex.inc;" in nginx
    server_start = nginx.index("server {")
    assert nginx.index("include /etc/nginx/fg-noindex.inc;") > server_start
    before_include = nginx.split("server {")[1].split("include /etc/nginx/fg-noindex.inc;")[0]
    assert "add_header X-Robots-Tag" not in before_include


def test_compose_defaults_noindex_zero_and_v12_example_documents_one():
    compose = (ROOT / "deploy/docker-compose.yml").read_text()
    assert 'FG_NOINDEX: "${FG_NOINDEX:-0}"' in compose
    v12 = (ROOT / "deploy/v12/deploy.env.example").read_text()
    assert "FG_NOINDEX=1" in v12


def test_robots_sitemap_are_generated_not_hardcoded():
    # robots.txt/sitemap.xml são gerados no build a partir de VITE_PUBLIC_ORIGIN
    # (web/src/ui/publicOrigin.ts + vite.config.ts); não há host fixo em web/public.
    assert not (ROOT / "web/public/robots.txt").exists()
    assert not (ROOT / "web/public/sitemap.xml").exists()
    v12 = (ROOT / "deploy/v12/deploy.env.example").read_text()
    assert "VITE_PUBLIC_ORIGIN=" in v12
    compose = (ROOT / "deploy/docker-compose.yml").read_text()
    assert 'VITE_PUBLIC_ORIGIN: "${VITE_PUBLIC_ORIGIN:-}"' in compose
    assert 'FG_NOINDEX: "${FG_NOINDEX:-0}"' in compose
    dockerfile = (ROOT / "deploy/Dockerfile.web").read_text()
    assert "ARG VITE_PUBLIC_ORIGIN=" in dockerfile
    assert "ARG FG_NOINDEX=" in dockerfile
