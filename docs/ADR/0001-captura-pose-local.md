# ADR-0001 — Captura de pose com MediaPipe Pose Landmarker no navegador

**Status:** aceito (G0, 15/12/2026) · **Contexto:** PRD §8, M02, RF02–RF05

## Contexto

O PRD exige detectar eventos candidatos a queda a partir de vídeo sem transmitir imagens (H05, RF03) e com replays autorizados rotulados (RF02). O processamento poderia ocorrer no backend (upload do vídeo) ou no cliente.

## Decisão

- Pose estimada **no navegador** com MediaPipe Tasks Vision (Pose Landmarker), sobre `<video>` em replay ou webcam autorizada.
- Nenhum frame ou imagem bruta sai do cliente; o backend recebe apenas evidências derivadas (landmarks resumidos/features, conforme contrato do PRD §8.3).
- Assets do modelo (wasm + `.task`) carregados de URL fixada e versionada; a versão exata é registrada na evidência (`detector_version`).
- Qualidade insuficiente de landmarks (baixa visibilidade/tracking) vira estado visual **degradado**, nunca sinal de normalidade (RF05).

## Consequências

- ✅ H05 verificável por inspeção de rede (0 uploads de frames).
- ✅ Detecção local continua se a rede cair; só a coordenação remota depende de conexão.
- ⚠️ Desempenho varia por navegador/hardware; reportar ambiente nos testes (PRD §9.2.8).
- ⚠️ Vídeos de demonstração precisam de fonte autorizada; sem confirmação de licença, usamos apenas vídeos autorais/sintéticos declarados.
