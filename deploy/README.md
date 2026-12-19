# Deploy inicial (protótipo, modo TESTE)

Artefatos de deploy para a URL pública da demo (RF01, M10). **Ainda não executado nem
verificado neste repositório**: exige host/VPS, domínio com DNS e credenciais próprios do PO.

Arquivos:
- `VPS_UBUNTU.md` — passo a passo para VPS Ubuntu limpa com Docker, firewall, healthchecks e operação.
- `preflight.sh` — verifica DNS (dig), portas 80/443, Docker/Compose e nomes do `.env` (sem imprimir valores).
- `smoke.sh` — verificação pós-deploy (`./deploy/smoke.sh https://<host>`), sem usar segredos.
- `docker-compose.traefik.yml` — override para o Traefik compartilhado da VPS (sem Caddy;
  só o `web`/nginx na rede externa `proxy`; backend/db só na rede interna; labels
  `traefik.*` com roteador/serviço nomeados por `FG_TRAEFIK_NAME`, padrão `fallguard`;
  sem portas publicadas pelo Compose).
- `v12/deploy.env.example` + `../docs/DEPLOY_V12_SUBDOMAIN.md` — segundo projeto Compose
  (`-p fallguard-v12`, volume/banco próprios, roteador `fallguard-v12`) no mesmo Traefik.
- `nginx.conf` — SPA + proxy `/v1`/SSE sem buffer para `backend:8000` e cabeçalhos de segurança.
- `docker-compose.yml` — modo alternativo com Caddy (`db`, `backend`, `web` com healthchecks;
  80/443 publicados).
- `.env.example` (raiz do repo) — **somente nomes** de variáveis, sem valores.
- `../docs/TLS_GUIDE.md` — TLS, cabeçalhos e checklist de exposição.

## O que sobe

- `db` — PostgreSQL 16 (dados efêmeros; sessões expiram conforme `FG_SESSION_TTL_HOURS`, padrão 24 h, e são apagadas).
- `backend` — FastAPI (`deploy/Dockerfile.backend`), migrações aplicadas na subida.
- `web` — build estático Vite + Caddy com HTTPS automático (`deploy/Dockerfile.web`),
  proxy same-origin `/v1/*` com SSE sem buffer, fallback SPA para `/demo`, `/monitor`,
  `/care`, `/incidents/{id}`, e CSP também como cabeçalho HTTP.

O build web gera as fixtures **SINTÉTICAS** autorais (vídeo e série IMU) e os assets
self-hosted do MediaPipe; nenhum dataset é baixado ou redistribuído.

## Subir

1. Copie `.env.example` (só nomes) para um arquivo de ambiente **fora do Git**
   (ex.: `/etc/fallguard/deploy.env`, permissão `600`) e preencha:
   ```
   FG_DB_PASSWORD=<senha forte>
   FG_PUBLIC_HOST=demo.exemplo.org
   ```
2. Aponte o DNS do domínio para o host e libere as portas 80/443.
3. No host, a partir da raiz do repositório (modo Traefik compartilhado):
   ```bash
   docker compose -p fallguard -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml \
     --env-file /etc/fallguard/deploy.env up -d --build
   ```
4. Verifique `https://<FG_PUBLIC_HOST>/healthz` e abra `https://<FG_PUBLIC_HOST>/demo`.
5. Siga o checklist de TLS, cabeçalhos e exposição em [`docs/TLS_GUIDE.md`](../docs/TLS_GUIDE.md).

## Limitações deste deploy

- Não há CI/CD nem backup: o banco é descartável por desenho (dados de demo).
- Rate limiting em memória (instância única) e papéis de demo separados por token efêmero
  (ver `docs/LIMITATIONS.md` e `docs/TLS_GUIDE.md`).
- O deploy real precisa ser validado em nova sessão pública (PRD §12, DoD) pelo PO.
