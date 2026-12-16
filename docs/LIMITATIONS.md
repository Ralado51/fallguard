# Limitações conhecidas

Documento vivo. Cada item diz o que **não** foi verificado ou o que o sistema **não** faz.
FallGuard é um protótipo experimental, sem validação clínica (PRD §2).

## Privacidade e rede (G1)

- **Telemetria do MediaPipe bloqueada, não removida.** `@mediapipe/tasks-vision` 1.4.0 tenta
  enviar logs a `odml.pa.googleapis.com/v1/log`. A CSP `connect-src 'self'` bloqueia o envio
  (verificado em Chromium headless, ver ADR-0003). O código do logger continua no bundle; a
  proteção depende da CSP estar presente.
- **CSP via `<meta>`.** Em produção deve ir também como cabeçalho HTTP (ainda não há servidor de
  produção). A meta tag não cobre `frame-ancestors` nem relatórios de violação.
- **Navegadores testados:** só Chromium headless 160 (Playwright). Firefox, Safari e Chrome
  com GPU real **não** foram testados.
- **Assets do MediaPipe fora do Git.** São gerados por `npm run assets` (roda em
  `predev`/`prebuild`), que **baixa o modelo do Google Storage uma vez** no build/instalação,
  com hash conferido. O navegador do usuário não acessa a CDN; a máquina que faz o build, sim.
- **HMR do Vite em headless:** o WebSocket de dev foi recusado pelo Chromium por
  *Local Network Access checks* (não pela CSP). Isso afeta só o recarregamento em dev.

## Pose (G0/G1)

- **Sem vídeo humano autorizado nos testes automatizados.** O teste usa uma figura palito
  sintética autoral, e o MediaPipe detectou "pose" em parte dos frames dela. Isso prova que o
  pipeline roda, **não** que a detecção em pessoas reais é adequada. Webcam/vídeo humano:
  verificação manual pendente.
- **Desempenho:** em headless com delegate CPU a vazão foi ~2–3 inferências/s; com WebGL por
  software (SwiftShader) cada inferência levou segundos. Os números não representam um
  navegador com GPU real e não servem como medida de latência (PRD §9.2.8).
