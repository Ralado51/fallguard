# ADR-0005 — MediaPipe Pose Landmarker em Web Worker ("quando viável")

**Status:** avaliado, **não implementado** (16/12/2026) · **Contexto:** PRD §8 ("MediaPipe Tasks Vision com Web Worker quando viável"), RF02–RF05, H05, ADR-0001, ADR-0003

## Contexto

O PRD prevê rodar o MediaPipe Tasks Vision em Web Worker "quando viável". Hoje o
`PoseLandmarker` roda na thread principal de `/spike.html` (`web/src/spike/SpikePosePage.tsx`):
o loop de `requestAnimationFrame` lê o `<video>`, chama `detectForVideo`, avalia qualidade e
desenha o esqueleto no canvas. Os testes atuais (privacidade, webcam fake, câmera negada/ausente,
contraste, mobile) passam nesse modelo, e não há medição de desempenho em hardware real.

## Opções avaliadas

1. **Manter na thread principal (status quo).** Zero mudança de comportamento; todos os testes
   continuam válidos; sem alegação de desempenho.
2. **Mover inferência para Web Worker dedicado (`type: "module"`).** A thread principal captura
   frames (`createImageBitmap(video)` ou `VideoFrame`) e transfere para o worker; o worker carrega
   `FilesetResolver.forVisionTasks("/mediapipe/wasm")` + `PoseLandmarker`, devolve landmarks por
   mensagem; a thread principal segue desenhando o esqueleto no canvas. Câmera e `<video>` ficam na
   thread principal (getUserMedia não existe em worker).
3. **Worker + OffscreenCanvas para desenho.** Também move o canvas para o worker; mais superfície
   de risco (transferência de controle do canvas, suporte a WebGL em worker variável).

## Prós do Worker (opção 2/3)

- Isola a inferência (potencialmente pesada em CPU) de animações/entrada de UI da thread principal.
- Pode reduzir engasgos visuais em máquinas lentas — **hipótese não medida**.

## Contras e riscos

- **Sem medição em hardware real:** não há dado de ganho de desempenho; qualquer alegação seria
  inventada (proibido pelo PRD/CLAUDE.md).
- **Compatibilidade do MediaPipe Tasks Vision em worker:** a biblioteca foi desenhada para o
  contexto da página; caminhos internos de criação de canvas/imagem e WebGL podem depender de
  `document`/`window`. Sem validação em navegadores reais, há risco de quebra no carregamento do
  modelo, na webcam fake ou no replay — exatamente os testes que precisam continuar verdes
  (privacidade, webcam, câmera negada/ausente, contraste).
- **Custo de transferência de frames:** `createImageBitmap`/`VideoFrame` por frame adiciona cópia
  e ciclo de vida (`close()`), podendo anular o ganho em vídeos pequenos de demo; o worker precisa
  de backpressure (descartar frames se a inferência atrasar), o que muda o comportamento de
  contagem de inferências/qualidade e os testes atuais.
- **CSP:** o `worker-src 'self' blob:` já existe no nginx/Caddy de produção, mas as metas CSP de
  `index.html`/`spike.html` não têm `worker-src`; seria necessário ajustar e revalidar os testes
  de privacidade (zero requisições externas, zero upload de mídia).
- **Complexidade de ciclo de vida:** parar câmera/replay precisa encerrar o worker e liberar
  bitmaps pendentes sem vazar mídia (RF03), além de manter o rótulo LIVE/REPLAY/SYNTHETIC e o
  heartbeat de cobertura iguais.
- **Contraste/rotas:** mover desenho para OffscreenCanvas mudaria o DOM/canvas e exigiria
  revalidar contraste e capturas de tela.

## Decisão

**Não implementar agora.** Manter a inferência na thread principal (opção 1) e registrar a
avaliação neste ADR. Critérios para reconsiderar (todos necessários):

1. Medição real em hardware modesto mostrando benefício perceptível (sem inventar números).
2. Prova de que `@mediapipe/tasks-vision` 1.4.0 funciona em Web Worker no Chromium/Firefox/Safari
   alvo, com WASM local e CSP `worker-src 'self'`.
3. Todos os testes de privacidade, webcam, câmera negada/ausente, contraste e mobile continuarem
   passando sem enfraquecer nenhum deles, com backpressure definido e documentado.
4. ADR atualizado com a decisão e as limitações de desempenho medidas.

## Consequências

- Nenhuma mudança de código neste passo; a arquitetura atual permanece conforme ADR-0001.
- O desvio "MediaPipe fora de Web Worker" continua registrado em `docs/TRACEABILITY.md` e
  `docs/LIMITATIONS.md` como avaliado e adiado, não como cumprido.
- Nenhuma alegação de ganho de desempenho é feita.
