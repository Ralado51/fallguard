#!/usr/bin/env bash
# Preflight de deploy do FallGuard (modo TESTE) atrás do Traefik COMPARTILHADO da VPS.
# Uso: ./deploy/preflight.sh <host> <ip-esperado> [arquivo-env]
#   host          domínio público (ex.: demo.exemplo.org) — NÃO fica gravado no repositório
#   ip-esperado   IPv4 que o DNS do host deve resolver
#   arquivo-env   padrão: /etc/fallguard/deploy.env (fora do Git)
# NUNCA imprime valores de variáveis; só confere nomes e presença.
# Não exige portas 80/443 livres: o Traefik compartilhado já escuta nelas.
set -euo pipefail

HOST="${1:-}"
EXPECTED_IP="${2:-}"
ENV_FILE="${3:-/etc/fallguard/deploy.env}"

if [ -z "$HOST" ] || [ -z "$EXPECTED_IP" ]; then
  echo "uso: $0 <host> <ip-esperado> [arquivo-env]" >&2
  exit 2
fi

FAIL=0
ok() { echo "OK   $*"; }
warn() { echo "AVISO $*" >&2; }
fail() { echo "FAIL $*" >&2; FAIL=1; }

# 1) DNS (dig +short)
if ! command -v dig >/dev/null 2>&1; then
  fail "dig não instalado (apt-get install -y dnsutils)"
else
  a_records=$(dig +short A "$HOST" | grep -E '^[0-9]+(\.[0-9]+){3}$' || true)
  if printf '%s\n' "$a_records" | grep -qx "$EXPECTED_IP"; then
    ok "DNS A $HOST → $EXPECTED_IP"
  else
    fail "DNS A $HOST = [$(echo "$a_records" | tr '\n' ' ')] (esperado $EXPECTED_IP); aguarde a propagação"
  fi
  aaaa=$(dig +short AAAA "$HOST" | grep -E ':' || true)
  if [ -n "$aaaa" ]; then
    warn "AAAA presente para $HOST; confirme se o IPv6 aponta para esta VPS"
  fi
fi

# 2) Traefik compartilhado responde pelo host (TLS em 443) e certificado
if ! command -v openssl >/dev/null 2>&1; then
  fail "openssl não instalado (apt-get install -y openssl)"
else
  # Handshake TLS usando o IP esperado e SNI do host (não depende da propagação completa).
  # FAIL só se o Traefik não responder; certificado ainda não emitido é AVISO (o roteador só
  # existe depois do primeiro `up`). Evita SIGPIPE do pipefail capturando a saída primeiro.
  tls_out=$(openssl s_client -servername "$HOST" -connect "${EXPECTED_IP}:443" -brief </dev/null 2>&1 || true)
  if printf '%s' "$tls_out" | grep -q "Protocol version"; then
    ok "Traefik responde por TLS em ${EXPECTED_IP}:443 para $HOST"
  else
    fail "Traefik não respondeu por TLS em ${EXPECTED_IP}:443 para $HOST (verifique rede/porta 443)"
  fi
  # Certificado válido para o host: antes do primeiro up o Traefik serve o certificado
  # padrão; isso é AVISO. O smoke.sh exige certificado válido após o deploy.
  if openssl s_client -servername "$HOST" -connect "${EXPECTED_IP}:443" -verify_hostname "$HOST" -verify_return_error </dev/null >/dev/null 2>&1; then
    ok "certificado TLS válido para $HOST"
  else
    warn "certificado TLS ainda não válido para $HOST (AVISO: esperado antes do primeiro up; confira com smoke.sh depois)"
  fi
fi

# 3) Que o Traefik responde pelo host (qualquer HTTP do roteador padrão antes do up)
if command -v curl >/dev/null 2>&1; then
  code=$(curl -skS --max-time 10 --resolve "${HOST}:443:${EXPECTED_IP}" -o /dev/null -w '%{http_code}' "https://${HOST}/" || echo 000)
  if [ "$code" != "000" ] && [ -n "$code" ]; then
    ok "Traefik responde pelo host (HTTP $code)"
  else
    fail "sem resposta HTTP do Traefik para https://${HOST}/ (verifique rede/porta 443)"
  fi
else
  fail "curl não instalado"
fi

# 4) Docker e Compose plugin
if command -v docker >/dev/null 2>&1 && docker version >/dev/null 2>&1; then
  ok "docker instalado e daemon acessível"
else
  fail "docker ausente ou daemon inacessível (ver deploy/VPS_UBUNTU.md)"
fi
if docker compose version >/dev/null 2>&1; then
  ok "docker compose plugin instalado"
else
  fail "docker compose plugin ausente"
fi

# 5) Variáveis do .env: SOMENTE nomes, sem imprimir valores
TRAEFIK_NET=""
if [ ! -r "$ENV_FILE" ]; then
  fail "arquivo de ambiente não encontrado/legível: $ENV_FILE"
else
  perms=$(stat -c '%a' "$ENV_FILE" 2>/dev/null || echo "")
  if [ -n "$perms" ] && [ "$perms" != "600" ] && [ "$perms" != "400" ]; then
    warn "permissões de $ENV_FILE são $perms (recomendado 600)"
  fi
  for name in FG_DB_PASSWORD FG_PUBLIC_HOST; do
    if grep -Eq "^[[:space:]]*${name}[[:space:]]*=[[:space:]]*[^[:space:]#]" "$ENV_FILE"; then
      ok "variável $name presente"
    else
      fail "variável obrigatória $name ausente ou vazia em $ENV_FILE"
    fi
  done
  for name in FG_TRAEFIK_NETWORK FG_TRAEFIK_ENTRYPOINT FG_TRAEFIK_CERTRESOLVER; do
    if grep -Eq "^[[:space:]]*${name}[[:space:]]*=[[:space:]]*[^[:space:]#]" "$ENV_FILE"; then
      ok "variável $name presente"
    else
      warn "$name ausente em $ENV_FILE (será usado o padrão do override Traefik)"
    fi
  done
  env_host=$(grep -E '^[[:space:]]*FG_PUBLIC_HOST[[:space:]]*=' "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '[:space:]"'"'"'')
  if [ -n "$env_host" ] && [ "$env_host" != "$HOST" ]; then
    fail "FG_PUBLIC_HOST no env não corresponde ao host passado ao preflight"
  fi
  TRAEFIK_NET=$(grep -E '^[[:space:]]*FG_TRAEFIK_NETWORK[[:space:]]*=' "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '[:space:]"'"'"'' || true)
  for name in FG_RATE_LIMIT_RPM FG_RATE_LIMIT_SESSION_RPM; do
    val=$(grep -E "^[[:space:]]*${name}[[:space:]]*=" "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '[:space:]' || true)
    if [ -n "$val" ] && [ "$val" -gt 1000 ] 2>/dev/null; then
      warn "$name está alto em $ENV_FILE; confirme se é intencional"
    fi
  done
fi
TRAEFIK_NET="${TRAEFIK_NET:-proxy}"

# 6) Rede externa do Traefik existe (compartilhada; não a criamos)
if command -v docker >/dev/null 2>&1 && docker version >/dev/null 2>&1; then
  if docker network inspect "$TRAEFIK_NET" >/dev/null 2>&1; then
    ok "rede externa do Traefik encontrada"
  else
    fail "rede externa do Traefik não encontrada (confira FG_TRAEFIK_NETWORK; o Traefik é compartilhado)"
  fi
fi

# 7) Arquivos de deploy presentes no diretório do repositório
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
for f in deploy/docker-compose.yml deploy/docker-compose.traefik.yml deploy/nginx.conf deploy/Dockerfile.backend deploy/Dockerfile.web deploy/smoke.sh; do
  if [ -f "$ROOT/$f" ]; then ok "arquivo $f"; else fail "arquivo ausente: $f"; fi
done

if [ "$FAIL" -ne 0 ]; then
  echo "PREFLIGHT: FALHOU" >&2
  exit 1
fi
echo "PREFLIGHT: OK ($HOST)"
