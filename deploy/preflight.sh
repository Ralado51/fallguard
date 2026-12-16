#!/usr/bin/env bash
# Preflight de deploy do FallGuard (modo TESTE).
# Uso: ./deploy/preflight.sh <host> <ip-esperado> [arquivo-env]
#   host          domínio público (ex.: demo.exemplo.org) — NÃO fica gravado no repositório
#   ip-esperado   IPv4 que o DNS do host deve resolver
#   arquivo-env   padrão: /etc/fallguard/deploy.env (fora do Git)
# NUNCA imprime valores de variáveis; só confere nomes e presença.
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
    warn "AAAA presente para $HOST ($(echo "$aaaa" | tr '\n' ' ')); confirme se o IPv6 aponta para esta VPS"
  fi
fi

# 2) Portas 80/443 livres no host
if command -v ss >/dev/null 2>&1; then
  for port in 80 443; do
    if ss -ltnH "sport = :$port" 2>/dev/null | grep -q .; then
      fail "porta $port já está em uso (pare o serviço antigo antes do up)"
    else
      ok "porta $port livre"
    fi
  done
else
  fail "ss não encontrado (pacote iproute2)"
fi

# 3) Docker e Compose plugin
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

# 4) Variáveis do .env: SOMENTE nomes, sem imprimir valores
if [ ! -r "$ENV_FILE" ]; then
  fail "arquivo de ambiente não encontrado/legível: $ENV_FILE"
else
  perms=$(stat -c '%a' "$ENV_FILE" 2>/dev/null || echo "")
  if [ -n "$perms" ] && [ "$perms" != "600" ] && [ "$perms" != "400" ]; then
    warn "permissões de $ENV_FILE são $perms (recomendado 600)"
  fi
  for name in FG_DB_PASSWORD FG_PUBLIC_HOST; do
    # Procura a chave com valor não vazio sem jamais ecoar o valor.
    if grep -Eq "^[[:space:]]*${name}[[:space:]]*=[[:space:]]*[^[:space:]#]" "$ENV_FILE"; then
      ok "variável $name presente"
    else
      fail "variável obrigatória $name ausente ou vazia em $ENV_FILE"
    fi
  done
  # O host do env deve ser o mesmo host verificado (comparação sem imprimir segredo).
  env_host=$(grep -E '^[[:space:]]*FG_PUBLIC_HOST[[:space:]]*=' "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '[:space:]"'"'"'')
  if [ -n "$env_host" ] && [ "$env_host" != "$HOST" ]; then
    fail "FG_PUBLIC_HOST no env não corresponde ao host passado ao preflight"
  fi
  # Aviso se alguém tentar limites altos de E2E em produção.
  for name in FG_RATE_LIMIT_RPM FG_RATE_LIMIT_SESSION_RPM; do
    val=$(grep -E "^[[:space:]]*${name}[[:space:]]*=" "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '[:space:]' || true)
    if [ -n "$val" ] && [ "$val" -gt 1000 ] 2>/dev/null; then
      warn "$name está alto ($val) em $ENV_FILE; confirme se é intencional"
    fi
  done
fi

# 5) Arquivos de deploy presentes no diretório do repositório
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
for f in deploy/docker-compose.yml deploy/Caddyfile deploy/Dockerfile.backend deploy/Dockerfile.web deploy/smoke.sh; do
  if [ -f "$ROOT/$f" ]; then ok "arquivo $f"; else fail "arquivo ausente: $f"; fi
done

if [ "$FAIL" -ne 0 ]; then
  echo "PREFLIGHT: FALHOU" >&2
  exit 1
fi
echo "PREFLIGHT: OK ($HOST)"
