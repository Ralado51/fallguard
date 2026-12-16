# ADR-0003 — Privacidade por padrão: minimização, sessões efêmeras, zero imagem no servidor

**Status:** aceito (G0, 15/12/2026) · **Contexto:** PRD §10, M09, RF01/RF24/RF25

## Contexto

O produto lida com vídeo de pessoas e dados derivados vinculáveis à saúde. A demo é pública e deve funcionar sem cadastro, sem coletar dados pessoais (RF01), preservando LGPD para qualquer piloto futuro.

## Decisão

- **Nada de imagem/áudio no servidor**: só evidências derivadas (features, não frames). Áudio nunca é solicitado. Vídeo bruto nunca é gravado.
- **Sessões efêmeras**: credencial gerada pelo servidor no POST /v1/demo/sessions; IDs de sessão fornecidos pelo cliente não são autenticação (RF25); limpeza proposta em até 24 h.
- **Pseudonimização**: `subject_ref` fictício por sessão; sem nome, telefone ou conta; sem identificação por rosto.
- **Segredos fora do Git** (já coberto pelo `.gitignore`: `.env*`, `data/`, `datasets/`, `*.mp4`); provas privadas do Nexus ficam fora do repositório.
- Entradas de demonstração: apenas vídeos autorais/sintéticos declarados ou datasets com licença confirmada na fonte — nada é redistribuído sem permissão.

## Adendo G1 (16/12/2026) — assets self-hosted e CSP

**Achado:** `@mediapipe/tasks-vision` 1.4.0 contém um logger que faz `POST` para
`https://odml.pa.googleapis.com/v1/log` (protobuf, com `x-goog-api-key`). Ele dispara na
inicialização/encerramento do landmarker e a cada 60 s. Antes, o wasm e o modelo também
vinham de CDN (jsDelivr / Google Storage) em runtime.

**Decisão:**
- Wasm e modelo servidos pela **própria origem** (`/mediapipe/…`). O script
  `web/scripts/fetch-mediapipe-assets.mjs` (roda em `predev`/`prebuild`) copia o wasm do
  pacote npm fixado em `1.4.0` e baixa o modelo `pose_landmarker_lite/float16/1` conferindo
  **SHA-256 fixado**. A pasta é ignorada pelo Git (licença de redistribuição do modelo não
  confirmada; repositório público).
- CSP nas páginas HTML: `connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`.
  A API é chamada via proxy same-origin (`/v1`), então nada precisa sair da origem.

**Evidência** (`web/e2e/privacy.spec.ts`, Chromium headless 160, delegate CPU, amostra sintética):
- Controle sem CSP: 2 tentativas de `POST` a `odml.pa.googleapis.com/v1/log` (interceptadas e
  abortadas pelo teste; nada enviado).
- Com CSP: 2 violações `connect-src` para esse endpoint, **0 requisições fora da origem**,
  inferência funcionando (165 inferências, 86 frames com pose em ~70 s).

## Consequências

- ✅ Isolamento e minimização verificáveis por testes de acesso e inspeção de rede.
- ✅ Superfície de dados pessoais mínima; base legal só se tornará necessária em piloto com pessoas reais.
- ⚠️ Sem vídeo bruto não há reprocessamento posterior — aceito: evidências derivadas bastam para o protótipo.
- ⚠️ Dados derivados ainda podem ser pessoais quando vinculados à saúde; qualquer uso além da demo exige avaliação LGPD/ética (PRD §10).
