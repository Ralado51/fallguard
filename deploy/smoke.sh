#!/usr/bin/env bash
# Smoke test de um deploy público do FallGuard (modo TESTE) atrás do Traefik compartilhado.
# Uso: ./deploy/smoke.sh https://<host-publico>
# O host é SEMPRE passado por argumento (não lido do ambiente).
# Não usa nem imprime segredos. Sai com código != 0 se algum passo falhar.
# SSE: FG_SMOKE_SSE_SECONDS (padrão 5) é o tempo máximo para receber o primeiro evento.
set -euo pipefail

if [ $# -lt 1 ] || [ -z "${1:-}" ]; then
  echo "uso: $0 https://<host-publico>" >&2
  exit 2
fi
if [[ "$1" != https://* ]]; then
  echo "use https://host (ex.: https://fallguard.exemplo.com.br)" >&2
  exit 2
fi
BASE="${1%/}"
HOST="${BASE#https://}"; HOST="${HOST%%/*}"
SSE_SECONDS="${FG_SMOKE_SSE_SECONDS:-5}"
WAIT_SECONDS="${FG_SMOKE_WAIT_SECONDS:-60}"
FAIL=0
ok() { echo "OK   $*"; }
warn() { echo "AVISO $*" >&2; }
fail() { echo "FAIL $*" >&2; FAIL=1; }

case "$BASE" in
  https://*) ;;
  *) fail "URL precisa ser https:// (recebido esquema não-HTTPS)" ;;
esac

# 1) certificado TLS válido para o host (verify_return_code 0 e hostname conferido)
if command -v openssl >/dev/null 2>&1; then
  if openssl s_client -servername "$HOST" -connect "${HOST}:443" -verify_hostname "$HOST" -verify_return_error </dev/null >/dev/null 2>&1; then
    ok "certificado TLS válido para $HOST"
  else
    fail "certificado TLS inválido/ausente para $HOST"
  fi
else
  fail "openssl não instalado; não foi possível verificar o certificado"
fi

# 2) /healthz — aguarda o web ficar saudável (até WAIT_SECONDS, padrão 60 s) antes de reprovar.
#    curl sem -k: valida o certificado também.
healthy=0
deadline=$(( $(date +%s) + WAIT_SECONDS ))
while :; do
  code=$(curl -sS --max-time 10 -o /tmp/fg_smoke_health.$$ -w '%{http_code}' "$BASE/healthz" || echo 000)
  body=$(cat /tmp/fg_smoke_health.$$ 2>/dev/null || true); rm -f /tmp/fg_smoke_health.$$
  if [ "$code" = "200" ] && printf '%s' "$body" | grep -q '"ok":true'; then
    healthy=1
    break
  fi
  if [ "$(date +%s)" -ge "$deadline" ]; then break; fi
  sleep 2
done
if [ "$healthy" = "1" ]; then ok "/healthz"; else fail "/healthz (HTTP $code) após aguardar ${WAIT_SECONDS}s"; fi

# 3) /demo responde HTML + cabeçalhos de segurança
hdr=$(mktemp /tmp/fg_smoke_hdr.XXXXXX)
trap 'rm -f "$hdr"' EXIT
code=$(curl -sS -D "$hdr" -o /dev/null -w '%{http_code}' "$BASE/demo" || echo 000)
if [ "$code" = "200" ]; then ok "/demo HTTP 200"; else fail "/demo retornou HTTP $code"; fi
if grep -qi '^content-security-policy:.*connect-src .self.' "$hdr"; then ok "CSP connect-src 'self'"; else fail "CSP connect-src ausente"; fi
if grep -qi '^content-security-policy:.*wasm-unsafe-eval' "$hdr"; then ok "CSP permite WASM (wasm-unsafe-eval)"; else fail "CSP sem wasm-unsafe-eval (MediaPipe/WASM pode ser bloqueado)"; fi
if grep -qi '^content-security-policy:.*worker-src .self. blob:' "$hdr"; then ok "CSP permite workers da mesma origem/blob"; else fail "CSP sem worker-src adequado"; fi
if grep -qi '^content-security-policy:.*media-src .self. blob:' "$hdr"; then ok "CSP permite mídia local/blob"; else fail "CSP sem media-src adequado"; fi
if grep -qi '^permissions-policy:.*camera=(self)' "$hdr"; then ok "Permissions-Policy camera=(self)"; else fail "Permissions-Policy com camera=(self) ausente (webcam quebraria)"; fi
if grep -qi '^x-content-type-options:.*nosniff' "$hdr"; then ok "X-Content-Type-Options: nosniff"; else fail "X-Content-Type-Options: nosniff ausente"; fi
# 3b) assets públicos do logo/favicon servidos (evita 403 por permissão e logo quebrado em /demo)
for asset in logo.svg logo-light.svg favicon.svg; do
  meta=$(curl -sS -o /dev/null -w '%{http_code} %{content_type}' "$BASE/$asset" || echo "000 erro")
  acode="${meta%% *}"; atype="${meta#* }"
  if [ "$acode" = "200" ] && printf '%s' "$atype" | grep -qi 'image/svg'; then
    ok "/$asset HTTP 200 ($atype)"
  else
    fail "/$asset HTTP $acode ($atype) — esperado 200 image/svg+xml"
  fi
done

# 3c) robots.txt público: bloqueia /v1/ e /care (e sitemap mínimo)
robots=$(curl -sS --max-time 10 "$BASE/robots.txt" || true)
if printf '%s' "$robots" | grep -q '^Disallow: /v1/' && printf '%s' "$robots" | grep -q '^Disallow: /care'; then
  ok "/robots.txt bloqueia /v1/ e /care"
else
  fail "/robots.txt ausente ou sem Disallow /v1/ e /care"
fi

# 4) rota protegida sem token → 401
code=$(curl -sS -o /dev/null -w '%{http_code}' "$BASE/v1/incidents" || echo 000)
if [ "$code" = "401" ]; then ok "/v1/incidents sem token → 401"; else fail "/v1/incidents sem token → HTTP $code (esperado 401)"; fi

# 5) criação de sessão efêmera → 201 com dois papéis (tokens nunca impressos)
resp=$(curl -sS -X POST "$BASE/v1/demo/sessions" || true)
TOKEN=$(printf '%s' "$resp" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d.get("mode")=="TEST" and d.get("token") and d.get("caregiver_token") and d.get("token")!=d.get("caregiver_token"); print(d["token"])' 2>/dev/null || true)
if [ -n "$TOKEN" ]; then ok "POST /v1/demo/sessions → sessão TEST com dois papéis"; else fail "POST /v1/demo/sessions não retornou sessão TEST com dois tokens"; fi

# 6) SSE sem buffer através do Traefik: pelo menos 1 evento (snapshot ou heartbeat)
#    deve chegar dentro de SSE_SECONDS; se houver buffering, nada chega antes do timeout.
if [ -n "$TOKEN" ]; then
  sse_body=$(mktemp /tmp/fg_smoke_sse.XXXXXX)
  sse_hdr=$(mktemp /tmp/fg_smoke_ssehdr.XXXXXX)
  curl -sS -N --max-time "$SSE_SECONDS" -D "$sse_hdr" -o "$sse_body" \
    -H "Authorization: Bearer ${TOKEN}" -H "Accept: text/event-stream" "$BASE/v1/events/stream" >/dev/null 2>&1 || true
  if grep -qi '^content-type: text/event-stream' "$sse_hdr" && grep -Eq '^event: (snapshot|heartbeat)' "$sse_body"; then
    ok "SSE entrega evento em ≤ ${SSE_SECONDS}s sem buffer"
  else
    fail "SSE não entregou evento em ${SSE_SECONDS}s (buffering/timeout ou rota quebrada)"
  fi
  rm -f "$sse_body" "$sse_hdr"
else
  fail "SSE não testado (sem token de sessão)"
fi
unset TOKEN resp

# 7) benchmark público rotulado SYNTHETIC
resp=$(curl -sS "$BASE/v1/benchmark" || true)
if printf '%s' "$resp" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d.get("input_mode")=="SYNTHETIC" and d.get("dataset",{}).get("label")=="SYNTHETIC"' 2>/dev/null; then
  ok "/v1/benchmark rotulado SYNTHETIC"
else
  fail "/v1/benchmark ausente ou sem rótulo SYNTHETIC"
fi

# 8) HTTP → HTTPS obrigatório
if [[ "$BASE" == https://* ]]; then
  code=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "http://${HOST}/demo" || echo 000)
  if [ "$code" = "301" ] || [ "$code" = "302" ] || [ "$code" = "308" ]; then
    ok "HTTP redireciona para HTTPS ($code)"
  else
    fail "HTTP não redirecionou para HTTPS (HTTP $code) — confira o entrypoint HTTP do Traefik"
  fi
fi

if [ "$FAIL" -ne 0 ]; then
  echo "SMOKE: FALHOU" >&2
  exit 1
fi
echo "SMOKE: OK ($BASE)"
