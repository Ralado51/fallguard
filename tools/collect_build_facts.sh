#!/usr/bin/env bash
# Coleta FATOS reprodutíveis e NÃO sensíveis do repositório (para docs/BUILD_EVIDENCE.md).
#
# Inclui apenas: commit/contagens/datas do Git, versões de ferramentas e dependências e
# contagem de testes que passaram AO EXECUTAR a suíte (backend, web unit e, por padrão, e2e).
# NÃO inclui nem inventa uso do Nexus, métricas de desempenho, resultados de validação
# humana, domínios, URLs, tokens, variáveis de ambiente ou conteúdo de logs.
#
# Uso: tools/collect_build_facts.sh [--no-e2e]
# Saída: Markdown no stdout. Para salvar, redirecione para um arquivo FORA do Git ou em data/.
set -uo pipefail

WITH_E2E=1
for arg in "$@"; do
  case "$arg" in
    --no-e2e) WITH_E2E=0 ;;
    -h|--help) echo "uso: $0 [--no-e2e]"; exit 0 ;;
    *) echo "argumento desconhecido: $arg" >&2; exit 2 ;;
  esac
done

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

have() { command -v "$1" >/dev/null 2>&1; }
ver() { "$@" 2>/dev/null | head -1 | tr -d '\r' || echo "indisponível"; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

count_field() { # arquivo campo -> número (0 se ausente)
  grep -oE "[0-9]+ ${2}" "$1" 2>/dev/null | tail -1 | awk '{print $1}' || true
}

echo "# Fatos de construção (reprodutíveis)"
echo
echo "Gerado por \`tools/collect_build_facts.sh\` em $(date -u +%Y-%m-%dT%H:%M:%SZ) (UTC)."
echo "Somente fatos objetivos; não contém uso do Nexus, desempenho nem validação humana."
echo

echo "## Git"
if have git && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "- Commit HEAD: \`$(git rev-parse HEAD)\` (\`$(git rev-parse --short HEAD)\`)"
  echo "- Branch: \`$(git rev-parse --abbrev-ref HEAD)\`"
  echo "- Total de commits: $(git rev-list --count HEAD)"
  echo "- Primeiro commit: $(git log --reverse --format=%aI | head -1)"
  echo "- Último commit: $(git log -1 --format=%aI)"
  dirty=$(git status --porcelain | wc -l | tr -d ' ')
  echo "- Arquivos modificados/não rastreados no momento da coleta: ${dirty}"
else
  echo "- Git indisponível ou fora de um checkout."
fi
echo

echo "## Versões de ferramentas"
echo "- node: $(have node && ver node --version || echo indisponível)"
echo "- npm: $(have npm && ver npm --version || echo indisponível)"
echo "- uv: $(have uv && ver uv --version || echo indisponível)"
echo "- python3: $(have python3 && ver python3 --version || echo indisponível)"
echo "- docker: $(have docker && ver docker --version || echo indisponível)"
echo "- git: $(have git && ver git --version || echo indisponível)"
echo

echo "## Versões de dependências (declaradas/instaladas)"
if have python3 && [ -f web/package.json ]; then
  python3 - <<'PY'
import json
from pathlib import Path
d = json.loads(Path("web/package.json").read_text())
for name, v in sorted({**d.get("dependencies", {}), **d.get("devDependencies", {})}.items()):
    print(f"- web `{name}`: {v}")
PY
fi
if have uv && [ -d backend ]; then
  (cd backend && uv run python -c 'import fastapi, pydantic, psycopg, uvicorn; print(f"- backend `fastapi`: {fastapi.__version__}"); print(f"- backend `pydantic`: {pydantic.__version__}"); print(f"- backend `psycopg`: {psycopg.__version__}"); print(f"- backend `uvicorn`: {uvicorn.__version__}")' 2>/dev/null) || echo "- backend: versões indisponíveis"
fi
echo

echo "## Testes executados"
fail=0
record() { # nome arquivo exit
  local name="$1" f="$2" rc="$3"
  local passed failed skipped errors
  passed=$(count_field "$f" "passed"); passed=${passed:-0}
  failed=$(count_field "$f" "failed"); failed=${failed:-0}
  skipped=$(count_field "$f" "skipped"); skipped=${skipped:-0}
  errors=$(count_field "$f" "error"); errors=${errors:-0}
  if [ "$rc" -ne 0 ]; then fail=1; fi
  echo "- **${name}**: ${passed} passed, ${failed} failed, ${skipped} skipped, ${errors} error (exit ${rc})"
}

if have uv && [ -d backend ]; then
  (cd backend && uv run pytest -q) >"$tmp/backend.log" 2>&1
  record "backend pytest (PostgreSQL real)" "$tmp/backend.log" "$?"
else
  echo "- **backend pytest**: não executado (uv ausente)"
  fail=1
fi

if have npm && [ -d web ]; then
  (cd web && npm test) >"$tmp/web.log" 2>&1
  record "web Vitest" "$tmp/web.log" "$?"
else
  echo "- **web Vitest**: não executado (npm ausente)"
  fail=1
fi

if [ "$WITH_E2E" -eq 1 ]; then
  if have npm && [ -d web ]; then
    (cd web && npm run e2e) >"$tmp/e2e.log" 2>&1
    record "Playwright e2e (Chromium headless)" "$tmp/e2e.log" "$?"
  else
    echo "- **Playwright e2e**: não executado (npm ausente)"
    fail=1
  fi
else
  echo "- **Playwright e2e**: omitido por \`--no-e2e\` (não contar como executado)"
fi

echo
echo "Nota: contagens vêm da execução real das suítes neste ambiente; fixtures são sintéticas e"
echo "não representam validação humana, uso do Nexus nem desempenho."
exit "$fail"
