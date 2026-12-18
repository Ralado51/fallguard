#!/bin/sh
# Gera o trecho incluído no server do nginx (deploy/nginx.conf): com FG_NOINDEX=1 envia
# `X-Robots-Tag: noindex, nofollow` em todas as respostas; padrão 0 não envia nada
# (v1.1 inalterada). Roda no entrypoint oficial da imagem nginx antes de iniciar o servidor.
set -eu
OUT="${FG_NOINDEX_FILE:-/etc/nginx/fg-noindex.inc}"
: > "$OUT"
if [ "${FG_NOINDEX:-0}" = "1" ]; then
  printf '%s\n' 'add_header X-Robots-Tag "noindex, nofollow" always;' > "$OUT"
fi
