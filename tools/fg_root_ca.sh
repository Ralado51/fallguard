#!/usr/bin/env bash
# Extrai a CA RAIZ da cadeia TLS real do host e formata o bloco C `FG_ROOT_CA_PEM`
# para colar em firmware/include/secrets.h (arquivo LOCAL, fora do Git).
#
# Uso: ./tools/fg_root_ca.sh [host] [arquivo-de-saida]
#   host             padrão: fallguard-v12.jjnetwork.com.br
#   arquivo-saida    opcional; se omitido imprime na tela. Use um caminho FORA do Git
#                    (ex.: ~/fallguard-artifacts/firmware-root-ca.txt).
#
# Requer: openssl e python3. Não imprime nem grava segredos: apenas o certificado
# público da CA raiz. O certificado só existe depois que o DNS e o Traefik do host
# estiverem no ar (ver docs/DEPLOY_V12_SUBDOMAIN.md).
set -euo pipefail

HOST="${1:-fallguard-v12.jjnetwork.com.br}"
OUT="${2:-}"

command -v openssl >/dev/null 2>&1 || { echo "erro: openssl não instalado" >&2; exit 2; }
command -v python3 >/dev/null 2>&1 || { echo "erro: python3 não instalado" >&2; exit 2; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# 1) Handshake com SNI do host, validando nome e cadeia contra o trust store do sistema.
if ! openssl s_client -servername "$HOST" -connect "${HOST}:443" -showcerts \
      -verify_hostname "$HOST" -verify_return_error </dev/null \
      >"$TMP/sclient.txt" 2>"$TMP/sclient.err"; then
  echo "erro: falha no handshake TLS/validação para $HOST:" >&2
  sed 's/^/  /' "$TMP/sclient.err" >&2
  exit 1
fi
grep -q "Verify return code: 0 (ok)" "$TMP/sclient.txt" || {
  echo "erro: cadeia TLS de $HOST não validou (Verify return code != 0)" >&2
  grep "Verify return code" "$TMP/sclient.txt" >&2 || true
  exit 1
}

# 2) Separa os certificados apresentados (folha -> intermediários -> raiz).
python3 - "$TMP/sclient.txt" "$TMP" <<'PY'
import sys, pathlib
text = pathlib.Path(sys.argv[1]).read_text(errors="replace")
out = pathlib.Path(sys.argv[2])
certs, cur = [], []
for line in text.splitlines():
    if "-----BEGIN CERTIFICATE-----" in line:
        cur = [line]
    elif cur:
        cur.append(line)
        if "-----END CERTIFICATE-----" in line:
            certs.append("\n".join(cur) + "\n")
            cur = []
if not certs:
    sys.exit("erro: nenhum certificado na resposta do servidor")
for i, pem in enumerate(certs, 1):
    (out / f"cert{i}.pem").write_text(pem)
(out / "count").write_text(str(len(certs)))
PY
COUNT="$(cat "$TMP/count")"
ROOT="$TMP/cert${COUNT}.pem"

# 3) Se o servidor não enviou a raiz (usual: só folha + intermediários), procura no
#    trust store do sistema a CA raiz autoassinada que emite o último certificado e
#    valida a cadeia.
SUBJ="$(openssl x509 -in "$ROOT" -noout -subject)"
ISSU="$(openssl x509 -in "$ROOT" -noout -issuer)"
if [ "${SUBJ#subject=}" != "${ISSU#issuer=}" ]; then
  TRUST="${SSL_CERT_FILE:-/etc/ssl/certs/ca-certificates.crt}"
  [ -r "$TRUST" ] || { echo "erro: trust store não encontrado em $TRUST" >&2; exit 1; }
  WANT="${ISSU#issuer=}"
  python3 - "$TRUST" "$TMP" "$WANT" <<'PY'
import sys, pathlib, subprocess
bundle, outdir, want = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3]
text = pathlib.Path(bundle).read_text(errors="replace")
certs, cur = [], []
for line in text.splitlines():
    if "-----BEGIN CERTIFICATE-----" in line:
        cur = [line]
    elif cur:
        cur.append(line)
        if "-----END CERTIFICATE-----" in line:
            certs.append("\n".join(cur) + "\n"); cur = []
for i, pem in enumerate(certs):
    f = outdir / f"trust{i}.pem"; f.write_text(pem)
    try:
        subj = subprocess.check_output(["openssl","x509","-in",str(f),"-noout","-subject"], text=True).strip()[len("subject="):]
        issu = subprocess.check_output(["openssl","x509","-in",str(f),"-noout","-issuer"], text=True).strip()[len("issuer="):]
    except Exception:
        continue
    if subj == issu and subj == want:
        (outdir / "root.pem").write_text(pem)
        sys.exit(0)
sys.exit(f"erro: CA raiz '{want}' não encontrada em {bundle}")
PY
  ROOT="$TMP/root.pem"
  # Valida a folha com a raiz escolhida + intermediários apresentados.
  cat $(for i in $(seq 2 "$COUNT"); do echo "$TMP/cert${i}.pem"; done) > "$TMP/intermediates.pem" 2>/dev/null || true
  if [ "$COUNT" -gt 1 ]; then
    openssl verify -CAfile "$ROOT" -untrusted "$TMP/intermediates.pem" "$TMP/cert1.pem" >/dev/null || {
      echo "erro: a CA raiz encontrada não valida a cadeia de $HOST" >&2; exit 1; }
  else
    openssl verify -CAfile "$ROOT" "$TMP/cert1.pem" >/dev/null || {
      echo "erro: a CA raiz encontrada não valida a cadeia de $HOST" >&2; exit 1; }
  fi
  SUBJ="$(openssl x509 -in "$ROOT" -noout -subject)"
fi

echo "OK: cadeia de $HOST validada ($COUNT certificado(s)); CA raiz:" >&2
echo "  $SUBJ" >&2
echo "  SHA-256: $(openssl x509 -in "$ROOT" -noout -fingerprint -sha256 | sed 's/^.*=//')" >&2

# 4) Formata o bloco C para secrets.h.
BLOCK="$(python3 - "$ROOT" <<'PY'
import sys, pathlib
pem = pathlib.Path(sys.argv[1]).read_text().strip().splitlines()
lines = ['#define FG_ROOT_CA_PEM \\']
for i, line in enumerate(pem):
    esc = line.replace('\\', '\\\\').replace('"', '\\"')
    suffix = ' \\' if i < len(pem) - 1 else ''
    lines.append(f'  "{esc}\\n"{suffix}')
print("\n".join(lines))
PY
)"

if [ -n "$OUT" ]; then
  # Bloqueia apenas caminhos DENTRO deste repositório (raiz do git), comparando caminho
  # absoluto resolvido; ~/fallguard-artifacts/... (fora do repo) é permitido.
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  REPO_ROOT="$(git -C "$SCRIPT_DIR/.." rev-parse --show-toplevel 2>/dev/null || true)"
  if [ -n "$REPO_ROOT" ]; then
    ABS_OUT="$(python3 -c 'import os,sys; print(os.path.realpath(os.path.abspath(sys.argv[1])))' "$OUT")"
    ABS_ROOT="$(python3 -c 'import os,sys; print(os.path.realpath(os.path.abspath(sys.argv[1])))' "$REPO_ROOT")"
    case "$ABS_OUT" in
      "$ABS_ROOT"|"$ABS_ROOT"/*)
        echo "erro: não grave dentro do repositório ($ABS_ROOT); use caminho fora do Git" >&2
        exit 2
        ;;
    esac
  fi
  printf '%s\n' "$BLOCK" > "$OUT"
  echo "Bloco FG_ROOT_CA_PEM gravado em: $OUT" >&2
else
  printf '%s\n' "$BLOCK"
fi
