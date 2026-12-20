# Operação na VPS (Traefik compartilhado)

Guia prático para operar o FallGuard em produção (modo TESTE). Use **sempre o projeto
`fallguard`** (`-p fallguard`) para não afetar outros containers do Traefik/VPS.
Comandos de backup/restauração foram **testados localmente** com um PostgreSQL 16 descartável
(volume + `pg_dump`/`pg_restore`); os demais são procedimentos operacionais ainda **não
executados contra a VPS real**.

```bash
cd /opt/fallguard
COMPOSE="docker compose -p fallguard -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml --env-file /etc/fallguard/deploy.env"
```

> Não use `docker stop $(docker ps -q)`, `docker system prune -a` nem `down` de outros
> projetos: o Traefik e outros serviços da VPS não pertencem ao projeto `fallguard`.

## Logs

```bash
# Todos os serviços do projeto fallguard
sudo $COMPOSE logs -f --tail=200

# Só backend / web / db
sudo $COMPOSE logs -f --tail=200 backend
sudo $COMPOSE logs -f --tail=200 web
sudo $COMPOSE logs -f --tail=200 db

# Últimas 100 linhas sem seguir
sudo $COMPOSE logs --tail=100 backend
```

Os logs do backend não imprimem tokens nem `Authorization`; o rate limiting é por IP e em
memória. Não copie saídas com dados de sessão para issues públicas.

## Rate limiting e IP real (v1.2)

O rate limiting do backend é por IP, em memória (instância única). O override v1.2 define o
limite geral padrão em **600/min** (`FG_RATE_LIMIT_RPM`); a v1.1 continua com **120/min** no
compose base. Para outro valor no projeto v1.2, defina `FG_RATE_LIMIT_RPM=<valor>` no
`/etc/fallguard-v12/deploy.env` (ex.: `6000`). A criação de sessão continua em 20/min
(`FG_RATE_LIMIT_SESSION_RPM`, compose base).

O caminho atual é **Traefik → nginx (`web`) → backend**, com **dois** proxies confiáveis à
frente do backend. O compose base define `FG_TRUSTED_PROXY_HOPS: "2"` e o override v1.2
mantém esse valor: o IP real do cliente é contado da direita no `X-Forwarded-For`. **Não use
1 hop** nesse caminho: a chave do limitador passaria a ser o IP do Traefik e todos os
clientes cairiam no mesmo limite.

Conferir a configuração renderizada (sem imprimir segredos):

```bash
# v1.2 (padrão 600; com FG_RATE_LIMIT_RPM=6000 no deploy.env, 6000)
sudo docker compose -p fallguard-v12 \
  -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml \
  -f deploy/v12/docker-compose.v12.yml \
  --env-file /etc/fallguard-v12/deploy.env config \
  | grep -E "FG_RATE_LIMIT_RPM|FG_TRUSTED_PROXY_HOPS"

# v1.1 (continua 120 e hops 2)
sudo docker compose -p fallguard \
  -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml \
  --env-file /etc/fallguard/deploy.env config \
  | grep -E "FG_RATE_LIMIT_RPM|FG_TRUSTED_PROXY_HOPS"
```

Resultado esperado: v1.2 padrão `FG_RATE_LIMIT_RPM: "600"`; com
`FG_RATE_LIMIT_RPM=6000` no `deploy.env`, `"6000"`; v1.1 `"120"`; em ambos
`FG_TRUSTED_PROXY_HOPS: "2"`. Testes locais do backend:

```bash
cd backend && uv run pytest tests/test_ratelimit.py -q
```

## Backup do PostgreSQL

O nome do volume é `<projeto>_db_data`; com `-p fallguard` é `fallguard_db_data`. Confira com:

```bash
docker volume ls | grep fallguard
```

### A) Backup lógico a quente (recomendado com o serviço no ar)

```bash
sudo mkdir -p /var/backups/fallguard && sudo chown "$USER" /var/backups/fallguard
sudo $COMPOSE exec -T db pg_dump -U fallguard -Fc fallguard \
  > /var/backups/fallguard/fallguard-$(date +%F-%H%M).dump
```

Restauração em banco limpo (use só em manutenção; o schema/migrações são aplicados na subida
do backend, então restaure antes de subir ou em um banco novo):

```bash
# Com o stack parado: sudo $COMPOSE down
sudo $COMPOSE up -d db
# recria o banco alvo e restaura o dump
sudo $COMPOSE exec -T db psql -U fallguard -d postgres -c "DROP DATABASE IF EXISTS fallguard;"
sudo $COMPOSE exec -T db psql -U fallguard -d postgres -c "CREATE DATABASE fallguard OWNER fallguard;"
sudo $COMPOSE exec -T db pg_restore -U fallguard -d fallguard --no-owner < /var/backups/fallguard/<arquivo>.dump
sudo $COMPOSE up -d
```

### B) Backup do volume de dados (cópia consistente com o banco parado)

```bash
# Para o projeto fallguard (NÃO afeta outros containers) e faz o tar do volume
sudo $COMPOSE stop db
sudo docker run --rm -v fallguard_db_data:/data:ro -v /var/backups/fallguard:/backup alpine \
  tar czf /backup/fallguard-pgdata-$(date +%F-%H%M).tgz -C /data .
sudo $COMPOSE start db
```

Restauração do volume (substitui o conteúdo do volume; faça com o banco parado):

```bash
sudo $COMPOSE stop db
# esvazia e extrai o backup no volume (cuidado: apaga os dados atuais do volume)
sudo docker run --rm -v fallguard_db_data:/data -v /var/backups/fallguard:/backup alpine \
  sh -c 'rm -rf /data/* /data/.[!.]* 2>/dev/null; tar xzf /backup/<arquivo>.tgz -C /data'
sudo $COMPOSE start db
sudo $COMPOSE ps
```

> O banco é descartável por desenho (sessões de demo expiram e são apagadas em ≤ 24 h). Faça
> backup apenas quando quiser preservar um estado de demonstração/evidência.

## Atualizar (deploy de novo commit)

```bash
cd /opt/fallguard
git status --short            # deve estar limpo
git log --oneline -1         # anote o commit atual (para rollback)
git pull --ff-only
sudo $COMPOSE build
sudo $COMPOSE up -d
sudo $COMPOSE ps              # aguarde db/backend/web healthy
./deploy/smoke.sh "https://${FG_PUBLIC_HOST}"
```

## Reverter para o commit anterior

```bash
cd /opt/fallguard
git log --oneline -5          # escolha o commit anterior desejado (ex.: <sha>)
git checkout <sha>
sudo $COMPOSE build
sudo $COMPOSE up -d
./deploy/smoke.sh "https://${FG_PUBLIC_HOST}"
# Para voltar a acompanhar a main depois:
git checkout main
```

`git checkout <sha>` não reescreve o histórico; registre o commit publicado no
`docs/BUILD_EVIDENCE.md` ou na sua anotação de entrega.

## Derrubar só o projeto fallguard (sem afetar outros containers)

```bash
# Para e remove os containers/rede do projeto fallguard; preserva o volume do banco
sudo $COMPOSE down

# Só parar (sem remover containers)
sudo $COMPOSE stop

# Subir de novo
sudo $COMPOSE up -d
```

Não rode `docker compose down` em outros diretórios/projetos, nem comandos globais como
`docker system prune`; o Traefik compartilhado continua intocado.

## Verificação rápida

```bash
sudo $COMPOSE ps
./deploy/smoke.sh "https://${FG_PUBLIC_HOST}"
```

O `smoke.sh` aguarda `/healthz` ficar saudável (até 60 s, `FG_SMOKE_WAIT_SECONDS`) antes de
reprovar e exige o argumento com `https://` (sem esquema: `use https://host`).
