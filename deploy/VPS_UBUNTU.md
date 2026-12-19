# Passo a passo — deploy na VPS Ubuntu com Docker

Guia operacional para publicar a demo (RF01, M10). **Não executado nem verificado neste
repositório**: exige VPS, domínio e credenciais do PO. Não coloque segredos no Git.

Há dois modos:
1. **Traefik compartilhado da VPS (padrão recomendado)** — usa `deploy/docker-compose.traefik.yml`;
   **não altera o Traefik**. O nginx do `web` fica na rede externa `proxy` e na rede interna;
   `backend` e `db` ficam só na rede interna, sem portas publicadas; nenhum container
   privilegiado, sem `docker.sock`, sem expor PostgreSQL.
2. **Caddy em VPS limpa (alternativa)** — usa só `deploy/docker-compose.yml` (Caddy com HTTPS
   automático nas portas 80/443). Ver a seção "Modo alternativo: Caddy em VPS limpa" no fim.

## Pré-requisitos

- VPS com Ubuntu 22.04 LTS ou 24.04 LTS, acesso SSH por chave, 1–2 GB RAM (o build gera as
  fixtures sintéticas e os assets do MediaPipe; 2 GB recomendado).
- Domínio com registro DNS `A` (e `AAAA` se houver IPv6) apontando para o IP da VPS.
- **Modo Traefik:** Traefik já em execução na VPS com a rede externa `proxy`, entrypoint
  `websecure` e certresolver `leresolver` (ou os nomes configurados em `FG_TRAEFIK_*`).
  Não altere o Traefik; apenas conecte o serviço `web` à rede `proxy`.
- Portas 22 e 443 liberadas no firewall da VPS e do provedor (80 conforme o desafio ACME do
  Traefik/Caddy).

## 1. Atualizar o sistema e instalar o Docker Engine + Compose plugin

```bash
sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y ca-certificates curl gnupg ufw dnsutils iproute2
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
docker version && docker compose version
```

## 2. Firewall

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

Não abra 5432 (PostgreSQL) nem 8000 (backend): só existem na rede interna do Compose.

## 3. Obter o código

```bash
sudo mkdir -p /opt/fallguard && sudo chown "$USER" /opt/fallguard
git clone https://github.com/Ralado51/fallguard.git /opt/fallguard
cd /opt/fallguard
git log --oneline -1   # registrar o commit publicado
```

## 4. Configurar o ambiente (fora do Git)

```bash
sudo mkdir -p /etc/fallguard
sudo cp /opt/fallguard/.env.example /etc/fallguard/deploy.env
sudo chmod 600 /etc/fallguard/deploy.env
sudoedit /etc/fallguard/deploy.env
```

Preencha `FG_DB_PASSWORD` (senha longa e única), `FG_PUBLIC_HOST` (domínio) e, no modo
Traefik, `FG_TRAEFIK_NETWORK=proxy`, `FG_TRAEFIK_ENTRYPOINT=websecure`,
`FG_TRAEFIK_CERTRESOLVER=leresolver` (o repositório guarda apenas os nomes em
`.env.example`; os valores ficam só neste arquivo da VPS). As demais variáveis são
opcionais e têm padrão no Compose. **Nunca** copie esse arquivo para o repo.

## 5. Modo Traefik compartilhado: preflight → build na VPS → up → smoke

```bash
cd /opt/fallguard
COMPOSE="docker compose -p fallguard -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml --env-file /etc/fallguard/deploy.env"

# 5.1 Preflight (DNS, Traefik responde pelo host/TLS, certificado, docker/compose,
#     nomes no env sem imprimir valores, rede externa do Traefik). NÃO exige 80/443 livres.
./deploy/preflight.sh "$FG_PUBLIC_HOST" "<IP-DA-VPS>" /etc/fallguard/deploy.env

# 5.2 Build na VPS (estágio nginx do web; fixtures sintéticas e assets do MediaPipe no build)
sudo $COMPOSE build

# 5.3 Subir (só o web entra na rede externa `proxy`; backend/db só na rede interna)
sudo $COMPOSE up -d

# 5.4 Aguardar healthchecks (db, backend, web:8080) e conferir
sudo $COMPOSE ps

# 5.5 Smoke (certificado válido, /healthz, CSP/WASM/workers, Permissions-Policy
#     camera=(self), nosniff, 401 sem token, sessão com dois papéis, SSE sem buffer,
#     benchmark SYNTHETIC)
./deploy/smoke.sh "https://${FG_PUBLIC_HOST}"
```

O roteador `fallguard` é criado pelas labels do serviço `web` (`Host(FG_PUBLIC_HOST)`,
`entrypoints=FG_TRAEFIK_ENTRYPOINT`, `tls=true`, `tls.certresolver=FG_TRAEFIK_CERTRESOLVER`,
serviço na porta interna 8080 do nginx). O nginx faz proxy same-origin de `/v1` e do SSE
para `backend:8000` na rede interna, sem buffer e com timeout longo (3600 s), e envia os
cabeçalhos de segurança (CSP equivalente à do Caddyfile, HSTS, `X-Content-Type-Options`,
`X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`).

### Se o certificado HTTPS falhar (modo Traefik)

1. **DNS ainda em propagação:** `dig +short A "$FG_PUBLIC_HOST"` deve retornar o IP da VPS
   (confira também `AAAA`).
2. **Serviço não está na rede do Traefik:** `docker network inspect proxy` deve listar o
   container `web`; confira `FG_TRAEFIK_NETWORK` e `traefik.docker.network`.
3. **Labels/entrypoint/certresolver:** `sudo $COMPOSE config | grep -A8 labels` deve mostrar
   `Host(...)`, `entrypoints=websecure`, `tls.certresolver=leresolver` (ou os nomes da VPS).
4. **Logs do Traefik (somente leitura; não altere o Traefik):** verifique se há erro de
   emissão para o host (ex.: `too many failed authorizations` → aguarde; DNS/porta 80/443
   bloqueados no provedor). O nginx do FallGuard não emite certificado.
5. **Desafio ACME:** confirme que as portas exigidas pelo Traefik estão abertas no firewall
   da VPS/provedor e que o registro CAA do domínio permite a CA usada pelo Traefik.
6. Depois de corrigir, `sudo $COMPOSE up -d` e rode `./deploy/smoke.sh "https://${FG_PUBLIC_HOST}"`.

## 6. Modo alternativo: Caddy em VPS limpa

Use apenas `deploy/docker-compose.yml` (sem o override Traefik), em uma VPS sem Traefik:

```bash
cd /opt/fallguard
COMPOSE="docker compose -p fallguard -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env"

# Pré-requisito: portas 80/443 livres (Caddy emite o certificado e redireciona HTTP→HTTPS).
sudo $COMPOSE build
sudo $COMPOSE up -d
sudo $COMPOSE ps
./deploy/smoke.sh "https://${FG_PUBLIC_HOST}"
```

Neste modo o `web` é o Caddy (portas 80/443 publicadas, healthcheck na API administrativa
local `:2019`), com o mesmo proxy `/v1`/SSE e os mesmos cabeçalhos de segurança definidos
em `deploy/Caddyfile`. O `preflight.sh` verifica o Traefik compartilhado e a rede externa;
em VPS limpa com Caddy, confira manualmente portas livres, DNS e `docker compose config`.
Troubleshooting do certificado: DNS propagado, portas 80/443 liberadas, logs do `web`
(`docker compose ... logs web`), limites do Let's Encrypt, volumes `caddy_data`/`caddy_config`
e registro CAA permitindo `letsencrypt.org`.

## 7. Operação

```bash
# logs
sudo docker compose -p fallguard -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env logs -f --tail=200

# atualizar (após push aprovado)
cd /opt/fallguard && git pull --ff-only
sudo docker compose -p fallguard -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env up -d --build

# parar (sem apagar volumes) / apagar tudo incluindo banco e certificados
sudo docker compose -p fallguard -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env down
sudo docker compose -p fallguard -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env down -v
```

- Sem backup: o banco é descartável por desenho (sessões expiram conforme `FG_SESSION_TTL_HOURS`, padrão 24 h, e são apagadas).
- Os volumes `caddy_data`/`caddy_config` guardam certificados e configuração do Caddy.
- Atualize o Docker regularmente (`apt-get upgrade`) e restrinja o acesso SSH.
- Rate limiting é por IP e em memória (instância única); ver `docs/LIMITATIONS.md`.
- Operação (logs, backup/restauração do Postgres, atualizar, reverter, derrubar só o projeto
  `fallguard`): `docs/OPERATIONS.md`.
