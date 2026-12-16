#!/usr/bin/env bash
# Smoke test de um deploy público do FallGuard (modo TESTE).
# Uso: ./deploy/smoke.sh https://demo.exemplo.org
# Não usa nem imprime segredos. Sai com código != 0 se algum passo falhar.
set -euo pipefail

BASE="${1:-${FG_PUBLIC_HOST:+https://${FG_PUBLIC_HOST}}}"
if [ -z "${BASE}" ]; then
  echo "uso: $0 https://<host-publico>" >&2
  exit 2
fi
BASE="${BASE%/}"
FAIL=0
ok() { echo "OK   $*"; }
fail() { echo "FAIL $*" >&2; FAIL=1; }

case "$BASE" in
  https://*) ;;
  *) echo "AVISO: URL não é HTTPS ($BASE); para produção use https://" >&2 ;;
esac

# 1) healthz
code=$(curl -sS -o /tmp/fg_smoke_health.$$ -w '%{http_code}' "$BASE/healthz" || echo 000)
body=$(cat /tmp/fg_smoke_health.$$ 2>/dev/null || true); rm -f /tmp/fg_smoke_health.$$
if [ "$code" = "200" ] && printf '%s' "$body" | grep -q '"ok":true'; then ok "/healthz"; else fail "/healthz (HTTP $code)"; fi

# 2) /demo responde HTML e cabeçalho CSP presente
headers=$(curl -sS -D - -o /dev/null "$BASE/demo" || true)
if printf '%s' "$headers" | head -1 | grep -q ' 200'; then ok "/demo HTTP 200"; else fail "/demo não retornou 200"; fi
if printf '%s' "$headers" | grep -qi '^content-security-policy:.*connect-src'; then ok "CSP connect-src presente"; else fail "CSP connect-src ausente"; fi

# 3) rota protegida sem token → 401
code=$(curl -sS -o /dev/null -w '%{http_code}' "$BASE/v1/incidents" || echo 000)
if [ "$code" = "401" ]; then ok "/v1/incidents sem token → 401"; else fail "/v1/incidents sem token → HTTP $code (esperado 401)"; fi

# 4) criação de sessão efêmera → 201 com token e caregiver_token (sem imprimir tokens)
resp=$(curl -sS -X POST "$BASE/v1/demo/sessions" || true)
if printf '%s' "$resp" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d.get("mode")=="TEST" and d.get("token") and d.get("caregiver_token") and d.get("token")!=d.get("caregiver_token")' 2>/dev/null; then
  ok "POST /v1/demo/sessions → sessão TEST com dois papéis"
else
  fail "POST /v1/demo/sessions não retornou sessão TEST com dois tokens"
fi

# 5) benchmark público rotulado SYNTHETIC
resp=$(curl -sS "$BASE/v1/benchmark" || true)
if printf '%s' "$resp" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d.get("input_mode")=="SYNTHETIC" and d.get("dataset",{}).get("label")=="SYNTHETIC"' 2>/dev/null; then
  ok "/v1/benchmark rotulado SYNTHETIC"
else
  fail "/v1/benchmark ausente ou sem rótulo SYNTHETIC"
fi

# 6) HTTP → HTTPS (quando BASE é https)
if [[ "$BASE" == https://* ]]; then
  host="${BASE#https://}"; host="${host%%/*}"
  code=$(curl -sS -o /dev/null -w '%{http_code}' "http://$host/demo" || echo 000)
  if [ "$code" = "301" ] || [ "$code" = "302" ] || [ "$code" = "308" ]; then ok "HTTP redireciona para HTTPS ($code)"; else fail "HTTP não redirecionou para HTTPS (HTTP $code)"; fi
fi

if [ "$FAIL" -ne 0 ]; then
  echo "SMOKE: FALHOU" >&2
  exit 1
fi
echo "SMOKE: OK ($BASE)"
