# Deploy v1.2 em subdomínio separado — `fallguard-v12.jjnetwork.com.br`

> **Preparado e validado localmente; NÃO executado na VPS.** Este roteiro cria um **segundo
> projeto Compose** (`-p fallguard-v12`) no mesmo host, ao lado do projeto `fallguard`
> (v1.1), usando o Traefik **compartilhado** sem alterá-lo. Nada aqui deve ser rodado sem
> autorização do PO para deploy.

## Garantias de isolamento

- Projeto Compose próprio: `FG_COMPOSE_PROJECT=fallguard-v12` e `-p fallguard-v12` →
  containers `fallguard-v12-*`, rede interna `fallguard-v12_internal` e volume
  **`fallguard-v12_db_data`** (banco PostgreSQL próprio).
- Traefik: o override `deploy/docker-compose.traefik.yml` agora usa
  `FG_TRAEFIK_NAME` no nome do **roteador**, do **serviço** e de qualquer middleware
  (padrão `fallguard` = v1.1). No v1.2, `FG_TRAEFIK_NAME=fallguard-v12` → roteador
  `fallguard-v12` e serviço `fallguard-v12`, sem colidir com o roteador `fallguard` da v1.1.
  (As labels estão em formato de lista porque o Compose só interpola variáveis no valor da
  label, não na chave; não há labels de middleware neste override — se forem adicionadas,
  devem usar o mesmo prefixo.)
- Só o serviço `web` entra na rede externa `proxy`; `backend` e `db` ficam na rede interna.
- **Saída de rede do backend v1.2 (rc18):** o backend também entra na rede bridge `egress`
  (criada pelo override `deploy/v12/docker-compose.v12.yml`; **não** é `internal` e **não**
  publica portas), exclusivamente para alcançar SMTP/WhatsApp das notificações. Somente o
  `backend` entra em `egress`; `db` continua só em `internal`; `web` continua em `internal` +
  `proxy`; o `backend` **não** entra em `proxy`/Traefik. A v1.1 não usa esse override e
  permanece sem rede de saída (backend só em `internal`).
- Flags v1.2 **apenas** no arquivo de ambiente do projeto v1.2:
  `FG_V12_AGENTS=1`, `FG_V12_MOBILITY=1`, `VITE_V12_UX=1`, `FG_V12_GEO=0`,
  `FG_GEO_PROVIDER=synthetic`, `FG_LLM_ENABLED=0`.
- **Proibido neste roteiro:** parar/reiniciar/editar o projeto `fallguard` (v1.1), o
  container/config do Traefik, `/opt/fallguard` e `/etc/fallguard/`; `docker system prune`
  (ou `prune -a`); `docker compose down -v` fora do diretório/projeto `fallguard-v12`.

## 0. Pré-requisitos (na VPS)

- DNS: registro `A` de `fallguard-v12.jjnetwork.com.br` → IP da VPS (aguarde propagar).
- Rede externa `proxy` do Traefik já existente (a mesma usada pela v1.1) e o Traefik
  respondendo em 443 com `certresolver=leresolver` (confira os nomes reais em
  `/etc/fallguard/deploy.env` da v1.1, **somente leitura**).
- Portas 80/443 já são do Traefik compartilhado; o projeto v1.2 **não** publica portas.

## 1. Clone separado (não toque em `/opt/fallguard`)

```bash
sudo mkdir -p /opt/fallguard-v12
sudo chown "$USER:$USER" /opt/fallguard-v12
git clone https://github.com/Ralado51/fallguard.git /opt/fallguard-v12
cd /opt/fallguard-v12
git checkout main   # ou a tag/commit aprovado pelo PO; registre: git log -1 --oneline
```

## 2. Arquivo de ambiente (fora do Git, chmod 600)

```bash
sudo install -d -m 750 /etc/fallguard-v12
sudo install -m 600 /dev/null /etc/fallguard-v12/deploy.env
sudo nano /etc/fallguard-v12/deploy.env
```

Conteúdo (modelo em `deploy/v12/deploy.env.example`; **não** copie o env da v1.1):

```ini
FG_COMPOSE_PROJECT=fallguard-v12
FG_TRAEFIK_NAME=fallguard-v12
FG_PUBLIC_HOST=fallguard-v12.jjnetwork.com.br
FG_DB_PASSWORD=<senha-forte-unica-fora-do-git>
FG_TRAEFIK_NETWORK=proxy
FG_TRAEFIK_ENTRYPOINT=websecure
FG_TRAEFIK_CERTRESOLVER=leresolver
FG_V12_AGENTS=1
FG_V12_MOBILITY=1
VITE_V12_UX=1
FG_V12_GEO=0
FG_GEO_PROVIDER=synthetic
FG_LLM_ENABLED=0
FG_SESSION_TTL_HOURS=720
```

Confira permissões (sem imprimir o segredo): `sudo stat -c '%a %U:%G' /etc/fallguard-v12/deploy.env`
deve mostrar `600 root:root` (ou o usuário que roda o compose).

## 3. Preflight, build, up, healthy e smoke

```bash
cd /opt/fallguard-v12
COMPOSE="docker compose -p fallguard-v12 -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml -f deploy/v12/docker-compose.v12.yml --env-file /etc/fallguard-v12/deploy.env"

# 3.1 Preflight (DNS, Traefik responde pelo host/TLS, docker/compose, nomes do env sem
#     imprimir valores, rede externa do Traefik). Troque <IP-DA-VPS> pelo IP real.
./deploy/preflight.sh fallguard-v12.jjnetwork.com.br <IP-DA-VPS> /etc/fallguard-v12/deploy.env
# esperado: "PREFLIGHT: OK (fallguard-v12.jjnetwork.com.br)"

# 3.2 Conferir que o projeto e as labels são do fallguard-v12 (sem segredos)
sudo $COMPOSE config | grep -E '^name:|traefik\.http|VITE_V12_UX|FG_V12|FG_LLM|FG_SESSION_TTL'
# esperado: name: fallguard-v12; roteador/serviço fallguard-v12; Host(`fallguard-v12...`);
# VITE_V12_UX: "1"; FG_V12_AGENTS: "1"; FG_V12_MOBILITY: "1"; FG_V12_GEO: "0"; FG_LLM_ENABLED: "0"; FG_SESSION_TTL_HOURS: "720"

# 3.3 Build das imagens na VPS (backend e web; web com VITE_V12_UX=1)
sudo $COMPOSE build

# 3.4 Subir somente o projeto fallguard-v12
sudo $COMPOSE up -d

# 3.5 Aguardar os três healthchecks (db, backend, web)
for i in $(seq 1 40); do
  st=$(docker ps --filter label=com.docker.compose.project=fallguard-v12 \
        --format '{{.Names}} {{.Status}}')
  echo "$st"
  echo "$st" | grep -c '(healthy)' | grep -qx 3 && break
  sleep 3
done
sudo $COMPOSE ps

# 3.5b Origem pública no build: o --env-file do v1.2 define
#     VITE_PUBLIC_ORIGIN=https://fallguard-v12.jjnetwork.com.br (canonical/OG/sitemap) e
#     FG_NOINDEX=1 (sem sitemap; X-Robots-Tag: noindex no nginx).

# 3.6 Smoke (TLS válido, /healthz, CSP/WASM, 401, sessão, SSE sem buffer, benchmark,
#     logo/favicon SVG acessíveis). Nota 18/12/2026: o host v1.2 respondia 403 em
#     /logo.svg e /favicon.svg porque o COPY preservava permissões restritivas do
#     checkout; a imagem web agora executa `chmod -R a+rX /srv` — reconstrua a imagem
#     (`up -d --build` no passo 3.4) antes do smoke.
./deploy/smoke.sh "https://fallguard-v12.jjnetwork.com.br"

# 3.7 Confirmar que o gateway v2 está LIGADO neste projeto (esperado 401 sem token;
#     404 indicaria flag desligada)
curl -sS -o /dev/null -w '%{http_code}\n' "https://fallguard-v12.jjnetwork.com.br/v1/v2/coverage"
```

Depois, abra `https://fallguard-v12.jjnetwork.com.br/care` com um `caregiver_token` e
confirme o cartão de cobertura v2 (requer `VITE_V12_UX=1`, já no build do v1.2).

## 4. Confirmar que a v1.1 e o Traefik não foram tocados

```bash
# Somente leitura:
docker ps --filter label=com.docker.compose.project=fallguard --format '{{.Names}} {{.Status}}'
docker network inspect proxy --format '{{range .Containers}}{{.Name}} {{end}}'
```

Os containers `fallguard-*` da v1.1 devem continuar `Up (healthy)`; a rede `proxy` deve
listar também `fallguard-v12-web-1` além do `web` da v1.1. Não reinicie nem altere o
Traefik: o roteador `fallguard-v12` é descoberto pelas labels do container.

Conferir a rede de saída do backend v1.2 (rc18 — só notificações):

```bash
# Só o backend do v1.2 deve aparecer na rede egress; db e web NÃO:
docker network inspect fallguard-v12_egress --format '{{range .Containers}}{{.Name}} {{end}}'
# backend e db na internal; web também na proxy (Traefik):
docker network inspect fallguard-v12_internal --format '{{range .Containers}}{{.Name}} {{end}}'
docker network inspect proxy --format '{{range .Containers}}{{.Name}} {{end}}'
```

No `docker compose config` do projeto v1.2: `backend` em `internal` + `egress`; `db` só em
`internal`; `web` em `internal` + `proxy`; rede `egress` com `driver: bridge` (sem
`internal: true`, sem portas publicadas). Na v1.1 (sem o override v1.2): `backend` só em
`internal` e nenhuma rede `egress`.

## 5. Rollback (somente o projeto v1.2)

```bash
cd /opt/fallguard-v12
COMPOSE="docker compose -p fallguard-v12 -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml -f deploy/v12/docker-compose.v12.yml --env-file /etc/fallguard-v12/deploy.env"

# Para e remove containers/rede do fallguard-v12; o volume fallguard-v12_db_data é mantido.
sudo $COMPOSE down
# Se quiser apagar também os dados do projeto v1.2 (explícito, só este projeto):
# sudo $COMPOSE down -v

# Opcional: remover o clone e o env do v1.2 (nunca o /opt/fallguard da v1.1):
# sudo rm -rf /opt/fallguard-v12 /etc/fallguard-v12
```

Ao remover os containers do projeto `fallguard-v12`, o roteador `fallguard-v12` some
sozinho do Traefik; o roteador `fallguard` da v1.1 continua. Se o DNS do subdomínio tiver
sido criado só para este teste, remova-o. **Nunca** rode `docker system prune` (afetaria
imagens/redes de outros projetos do host).

## 6. Atualização futura (quando autorizado)

```bash
cd /opt/fallguard-v12 && git pull --ff-only
COMPOSE="docker compose -p fallguard-v12 -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml -f deploy/v12/docker-compose.v12.yml --env-file /etc/fallguard-v12/deploy.env"
sudo $COMPOSE build && sudo $COMPOSE up -d
./deploy/smoke.sh "https://fallguard-v12.jjnetwork.com.br"
```

## 7. O que foi validado localmente e o que só a VPS prova

Validado localmente (17/12/2026, WSL, sem VPS):

- `docker compose -p fallguard-v12 -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml --env-file <env local>` → `config` OK:
  `name: fallguard-v12`; labels `traefik.http.routers.fallguard-v12.*`,
  `traefik.http.services.fallguard-v12.*`, `Host(...)`, `VITE_V12_UX: "1"`,
  `FG_V12_AGENTS: "1"`, `FG_V12_MOBILITY: "1"`, `FG_V12_GEO: "0"`, `FG_LLM_ENABLED: "0"`, `FG_SESSION_TTL_HOURS: "720"`;
  volume `fallguard-v12_db_data`; rede interna `fallguard-v12_internal`.
- Sem `FG_TRAEFIK_NAME`/`FG_COMPOSE_PROJECT` (v1.1), o config continua `name: fallguard`,
  roteador/serviço `fallguard` e `VITE_V12_UX: "0"` (comportamento v1.1 preservado).
- Build das imagens `fallguard-v12-backend` e `fallguard-v12-web` (com `VITE_V12_UX=1`)
  concluído com `docker compose build` local.

Só a VPS prova:

- Propagação do DNS `fallguard-v12.jjnetwork.com.br` e emissão do certificado Let's Encrypt
  pelo Traefik compartilhado (ACME/HTTP-01), além do roteamento pelo Traefik.
- Que a rede externa `proxy` existe com esse nome e aceita o segundo `web`, e que os
  containers da v1.1 e o Traefik seguem intactos sob convivência.
- Firewall/portas 80/443 do host, healthchecks reais, `smoke.sh` público, SSE sem buffer
  através do Traefik para o v1.2 e o comportamento real do `/care` com `VITE_V12_UX=1`.
- Que o volume `fallguard-v12_db_data` persiste entre reinícios e fica isolado do banco v1.1.
