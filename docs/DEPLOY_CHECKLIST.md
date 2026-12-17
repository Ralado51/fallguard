# Checklist de deploy público (modo TESTE)

Passo a passo genérico para publicar a demo atrás do Traefik compartilhado da VPS.
Use `fallguard.exemplo.com.br` como placeholder — o domínio real fica apenas no `.env` da
VPS (`FG_PUBLIC_HOST`), nunca em arquivo do repositório. **Nada aqui foi executado contra a
VPS real**: é um roteiro operacional.

## 0. Antes de começar

- [ ] VPS Ubuntu com Docker Engine + Compose plugin instalados (ver `deploy/VPS_UBUNTU.md`).
- [ ] Traefik compartilhado já em execução, com rede externa `proxy`, entrypoint `websecure`
      e certresolver `leresolver` (ou os nomes configurados em `FG_TRAEFIK_*`). **Não altere o
      Traefik.**
- [ ] DNS `A` de `fallguard.exemplo.com.br` apontando para o IP da VPS (aguarde a propagação).
- [ ] Portas 22 e 443 liberadas no firewall da VPS e do provedor (80 conforme o desafio ACME).
- [ ] Repositório clonado em `/opt/fallguard`, commit registrado (`git log -1`).

## 1. Ambiente na VPS (fora do Git)

- [ ] Copiar `.env.example` para `/etc/fallguard/deploy.env` e `chmod 600`.
- [ ] Preencher (valores só na VPS):
  - `FG_DB_PASSWORD` (senha longa e única)
  - `FG_PUBLIC_HOST=fallguard.exemplo.com.br`
  - `FG_TRAEFIK_NETWORK=proxy`
  - `FG_TRAEFIK_ENTRYPOINT=websecure`
  - `FG_TRAEFIK_CERTRESOLVER=leresolver`
- [ ] Conferir que nenhum segredo/domínio real foi commitado (`git status` limpo).

## 2. Preflight

```bash
cd /opt/fallguard
./deploy/preflight.sh fallguard.exemplo.com.br <IP-DA-VPS> /etc/fallguard/deploy.env
```

- [ ] DNS A confere com o IP; Traefik responde por TLS em 443 (FAIL só se não responder;
      certificado ainda não emitido é **AVISO** antes do primeiro `up`).
- [ ] Docker/Compose ok; nomes obrigatórios presentes no env (valores não são impressos).
- [ ] Rede externa `proxy` encontrada.

## 3. Build e subida

```bash
COMPOSE="docker compose -p fallguard -f deploy/docker-compose.yml -f deploy/docker-compose.traefik.yml --env-file /etc/fallguard/deploy.env"
sudo $COMPOSE build
sudo $COMPOSE up -d
sudo $COMPOSE ps
```

- [ ] `db`, `backend` e `web` healthy; nenhum container privilegiado; sem `docker.sock`.
- [ ] Só o `web` está na rede externa `proxy`; `backend`/`db` só na rede interna; nenhuma
      porta publicada pelo Compose (`docker ps` não mostra 5432/8000/8080 no host).
- [ ] `docker network inspect proxy` lista o container `web`.

## 4. Smoke pós-deploy

```bash
./deploy/smoke.sh https://fallguard.exemplo.com.br
```

O host é sempre argumento. O smoke verifica e precisa terminar com `SMOKE: OK`:

- [ ] Certificado TLS válido para o host (openssl + curl sem `-k`).
- [ ] `/healthz` → `200 {"ok":true}`.
- [ ] `/demo` → 200 com CSP (`connect-src 'self'`, `wasm-unsafe-eval` para MediaPipe/WASM,
      `worker-src 'self' blob:`, `media-src 'self' blob:`), `Permissions-Policy` com
      `camera=(self)` e `X-Content-Type-Options: nosniff`.
- [ ] `/v1/incidents` sem token → 401.
- [ ] `POST /v1/demo/sessions` → sessão TEST com dois papéis (tokens nunca impressos).
- [ ] SSE através do Traefik entrega pelo menos 1 evento (snapshot/heartbeat) em
      `FG_SMOKE_SSE_SECONDS` (padrão 5 s), provando ausência de buffer.
- [ ] `/v1/benchmark` rotulado `SYNTHETIC`.
- [ ] HTTP redireciona para HTTPS (301/302/308).

## 5. Verificação funcional no navegador

- [ ] Abrir `https://fallguard.exemplo.com.br/` em janela limpa: aviso de protótipo e de
      privacidade visíveis.
- [ ] `/demo`: cria sessão isolada sem login; banner "MODO TESTE" visível.
- [ ] `/spike.html`: webcam exige permissão explícita e funciona (Permissions-Policy
      `camera=(self)`); "Parar" libera a câmera; DevTools > Network sem frames/upload externo.
- [ ] `/monitor`: replay da fixture IMU rotulado **SYNTHETIC**.
- [ ] `/care` (inclusive no celular): cobertura, incidente em tempo real, reconhecer/resolver
      alcançáveis; sem rolagem horizontal.
- [ ] `/benchmark`: rótulo SYNTHETIC, denominadores e limitações visíveis.

## 6. Se algo falhar

- **Certificado:** ver seção "Se o certificado HTTPS falhar (modo Traefik)" em
  `deploy/VPS_UBUNTU.md` (DNS, rede `proxy`, labels/entrypoint/certresolver, logs somente
  leitura do Traefik, CAA/ACME). Não reinicie em loop nem altere o Traefik.
- **SSE sem evento no smoke:** conferir `proxy_buffering off` no `deploy/nginx.conf`, labels
  do router e se `/v1/events/stream` responde no backend (`$COMPOSE logs backend`).
- **Permissions-Policy/camera:** confirmar que o header chega do nginx e que a webcam é
  acessada pela mesma origem (`https://fallguard.exemplo.com.br`).
- **Healthcheck do `web`:** verificar `$COMPOSE logs web` e se `backend` está healthy.

## 7. Registro

- [ ] Anotar commit publicado, data/hora do smoke e link da demo (sem segredos).
- [ ] Atualizar `docs/BUILD_EVIDENCE.md` apenas com fatos verificáveis (script
      `tools/collect_build_facts.sh`), nunca com métricas inventadas.
