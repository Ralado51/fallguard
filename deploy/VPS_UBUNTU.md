# Passo a passo — VPS Ubuntu limpa com Docker

Guia operacional para publicar a demo (RF01, M10). **Não executado nem verificado neste
repositório**: exige VPS, domínio e credenciais do PO. Não coloque segredos no Git.

## Pré-requisitos

- VPS com Ubuntu 22.04 LTS ou 24.04 LTS, acesso SSH por chave, 1–2 GB RAM (o build gera as
  fixtures sintéticas e os assets do MediaPipe; 2 GB recomendado).
- Domínio com registro DNS `A` (e `AAAA` se houver IPv6) apontando para o IP da VPS.
- Portas 22, 80 e 443 liberadas no firewall da VPS e do provedor.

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

Preencha `FG_DB_PASSWORD` (senha longa e única) e `FG_PUBLIC_HOST` (domínio). As demais
variáveis são opcionais e têm padrão no Compose. **Nunca** copie esse arquivo para o repo.

## 5. Ordem exata: preflight → build na VPS → up → smoke

```bash
cd /opt/fallguard

# 5.1 Preflight (DNS, portas 80/443, docker/compose, nomes no env; nunca imprime valores)
./deploy/preflight.sh "$FG_PUBLIC_HOST" "<IP-DA-VPS>" /etc/fallguard/deploy.env

# 5.2 Build na VPS (as imagens são construídas localmente; fixtures sintéticas e assets
#     do MediaPipe são gerados no build — 2 GB de RAM recomendado)
sudo docker compose -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env build

# 5.3 Subir
sudo docker compose -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env up -d

# 5.4 Aguardar healthchecks e conferir
sudo docker compose -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env ps

# 5.5 Smoke (HTTPS, CSP, 401 sem token, sessão com dois papéis, benchmark SYNTHETIC, redirect)
./deploy/smoke.sh "https://${FG_PUBLIC_HOST}"
```

Os healthchecks devem ficar `healthy`:
- `db`: `pg_isready`;
- `backend`: `GET http://127.0.0.1:8000/healthz`;
- `web` (Caddy): API administrativa local `:2019/config/`.

## 6. Verificar o deploy

O `smoke.sh` confere `/healthz`, `/demo` + CSP, `401` em rota protegida sem token, criação
de sessão com dois papéis, `/v1/benchmark` rotulado SYNTHETIC e redirecionamento HTTP→HTTPS.
Siga também o checklist de `docs/TLS_GUIDE.md` e abra a URL em um navegador limpo (sessão
pública nova; PRD §12).

### Se o certificado HTTPS falhar

1. **DNS ainda em propagação:** rode `dig +short A "$FG_PUBLIC_HOST"` e compare com o IP da
   VPS. O Caddy só emite o certificado quando o domínio já resolve para esta máquina.
   Verifique também se há registro `AAAA` apontando para outro lugar.
2. **Portas 80/443 bloqueadas:** `sudo ufw status` deve mostrar 80 e 443 liberadas; libere
   também no firewall do provedor. `./deploy/preflight.sh` detecta porta em uso.
3. **Logs do Caddy:** `sudo docker compose -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env logs web | tail -100`
   — procure `obtaining certificate`, `challenge failed` ou `timeout`.
4. **Limites do Let's Encrypt:** repetidas tentativas falhas geram bloqueio temporário
   (erro `too many failed authorizations`). Corrija a causa (DNS/porta) e aguarde; não
   reinicie em loop.
5. **Volumes do Caddy:** não apague `caddy_data`/`caddy_config` sem necessidade; se o estado
   de emissão ficar corrompido, pare o `web`, remova apenas os volumes do Caddy e suba de novo.
6. **CAA/DNSSEC:** se o domínio tiver registro CAA, ele precisa permitir `letsencrypt.org`.
7. Depois de corrigir, `up -d` de novo e rode `./deploy/smoke.sh "https://${FG_PUBLIC_HOST}"`.

## 7. Operação

```bash
# logs
sudo docker compose -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env logs -f --tail=200

# atualizar (após push aprovado)
cd /opt/fallguard && git pull --ff-only
sudo docker compose -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env up -d --build

# parar (sem apagar volumes) / apagar tudo incluindo banco e certificados
sudo docker compose -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env down
sudo docker compose -f deploy/docker-compose.yml --env-file /etc/fallguard/deploy.env down -v
```

- Sem backup: o banco é descartável por desenho (sessões expiram e são apagadas em ≤ 24 h).
- Os volumes `caddy_data`/`caddy_config` guardam certificados e configuração do Caddy.
- Atualize o Docker regularmente (`apt-get upgrade`) e restrinja o acesso SSH.
- Rate limiting é por IP e em memória (instância única); ver `docs/LIMITATIONS.md`.
