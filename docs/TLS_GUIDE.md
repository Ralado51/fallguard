# Orientação de TLS e exposição pública (deploy inicial)

Guia operacional para publicar a demo (RF01, M10; PRD §10: TLS, CORS restrito, segredos fora
do Git). **Ainda não executado nem verificado neste repositório**: depende de host, domínio e
credenciais do PO. Os artefatos estão em `deploy/`.

## Topologia recomendada (dois modos)

- **Traefik compartilhado (padrão na VPS):** `deploy/docker-compose.traefik.yml` usa o
  Traefik existente (sem Caddy). O `web` (nginx, porta interna 8080) entra na rede externa
  `proxy` e na rede interna; `backend`/`db` ficam só na interna, sem portas publicadas. O
  TLS é terminado pelo Traefik (`entrypoint websecure`, `certresolver leresolver`); o nginx
  envia CSP/HSTS/Permissions-Policy/nosniff e faz proxy de `/v1` e SSE sem buffer.
- **Caddy em VPS limpa (alternativa):** `deploy/docker-compose.yml` sozinho, com Caddy
  emitindo o certificado nas portas 80/443.

Topologia do modo Caddy:

```
Internet ──443/80──► Caddy (HTTPS automático, CSP/HSTS, estático + proxy /v1) ──► backend:8000 ──► db:5432
```

- Apenas **80 e 443** ficam publicados no host (`deploy/docker-compose.yml`).
- `backend` e `db` só existem na rede interna do Compose (`expose`, sem `ports`).
- Todo o tráfego `/v1` é same-origin pelo Caddy (`connect-src 'self'` na CSP).

## TLS com Caddy

1. Aponte o DNS (`A`/`AAAA`) de `FG_PUBLIC_HOST` para o host e libere 80/443 no firewall
   (80 é necessário para o desafio ACME e o redirecionamento para HTTPS).
2. Suba o Compose com `FG_PUBLIC_HOST` definido (ver `deploy/README.md`). O Caddy obtém e
   renova certificados Let's Encrypt automaticamente; persista os volumes `caddy_data` e
   `caddy_config` (perdê-los força nova emissão e pode atingir limites de taxa do ACME).
3. O Caddy redireciona HTTP → HTTPS automaticamente. TLS 1.2/1.3 são os padrões do Caddy;
   não configure cifras antigas.
4. Cabeçalhos enviados pelo `deploy/Caddyfile`: `Content-Security-Policy`, `HSTS`,
   `X-Content-Type-Options`, `Referrer-Policy` e remoção do `Server`.

## Segredos e configuração

- `FG_DB_PASSWORD` e `FG_PUBLIC_HOST` ficam em um arquivo de ambiente **fora do Git**
  (ex.: `/etc/fallguard/deploy.env`, permissão `600`, dono root). Nunca commite `.env`.
- Use senha longa e única para o PostgreSQL; troque-a se houver suspeita de vazamento.
- Atrás do Caddy, o backend usa `FG_TRUST_PROXY=1` para ler o IP real de `X-Forwarded-For`
  no rate limiting. **Não** exponha o backend diretamente sem proxy, pois o cabeçalho seria
  forjável.
- Rate limiting (padrão): `FG_RATE_LIMIT_RPM=120` por minuto por IP nas rotas `/v1` e
  `FG_RATE_LIMIT_SESSION_RPM=20` para `POST /v1/demo/sessions` (`FG_RATE_LIMIT_WINDOW_S=60`).

## Checklist de verificação após publicar

- [ ] `curl -sI https://<FG_PUBLIC_HOST>/demo` → 200 e `Content-Security-Policy` presente.
- [ ] `curl -sI http://<FG_PUBLIC_HOST>/demo` → redireciona para `https://`.
- [ ] `openssl s_client -connect <FG_PUBLIC_HOST>:443 -servername <FG_PUBLIC_HOST>` → certificado
      válido e renovação gerenciada pelo Caddy.
- [ ] `curl -s https://<FG_PUBLIC_HOST>/healthz` → `{"ok":true}`.
- [ ] `curl -sI https://<FG_PUBLIC_HOST>/v1/incidents` → 401 (sem token), não 5xx.
- [ ] Portas 5432 e 8000 não respondem do exterior.
- [ ] Nova sessão pública em navegador limpo: `/demo` cria sessão isolada sem login.
- [ ] DevTools > Network em `/spike.html`/`/monitor`/`/care`: zero conexões fora da origem.

## Limitações conhecidas

- Rate limiting é em memória, por processo (instância única); várias réplicas exigiriam
  armazenamento compartilhado.
- Sem CORS permissivo: a API é consumida apenas na mesma origem pelo proxy do Caddy.
- Sem backup do banco: sessões de demo expiram e são apagadas em ≤ 24 h por desenho.
- A verificação real da URL pública e do certificado é pendência do PO (PRD §12, DoD).
