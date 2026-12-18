# Roteiro do vídeo de demonstração (PRD §14)

Guia de gravação da demo pública. **Sem métricas inventadas**: só mostre números que apareçam
na tela no momento da gravação (ex.: contagens do benchmark) e diga que são de cenários
SINTÉTICOS. A narração deve ser de uma **pessoa real** (voz gerada por IA é proibida pelas
regras oficiais e torna a entrega inelegível). Fale na sua língua nativa.

## Posicionamento e momento central

Posicionamento: **detectores de queda falham em silêncio**; o FallGuard mostra quando ninguém
está sendo observado e fecha o ciclo com uma pessoa. Sem afirmação de detecção superior,
prevenção ou validação clínica.

**Momento central do vídeo (LIVE):** com a placa ESP32-C3 + MPU-6050 ligada e o `/care`
mostrando a cobertura v2 (ACCEL/GYRO) como **Disponível** (heartbeat real, C06/C07), desligar
a placa ao vivo e mostrar o painel ir de **Disponível → Degradado → Sem cobertura** (C06/C07,
LIVE) — sem sinal não é “está tudo bem”. Em seguida, mostrar o ciclo do alerta de teste
(recebido ≠ reconhecido ≠ resolvido). Nenhum número de desempenho é inventado.

## Tempos sugeridos por cena

Alvo de edição ~4 min (ajuste à duração oficial da Submission guide; **não** invente tempos
medidos — são apenas um roteiro de gravação). Corte só tempo morto.

| Cena | Tela | Tempo sugerido | Conteúdo |
|---|---|---|---|
| 1 | Câmera/fala + `/` | 0:00–0:20 | Problema: pessoa idosa sozinha, cuidador; aviso de protótipo |
| 2 | Repositório/`git log` | 0:20–0:50 | Passo a passo da construção e uso do Nexus (modelo/agente) |
| 3 | `/` (início) | 0:50–1:00 | Hero, 3 passos, selos LIVE/REPLAY/SYNTHETIC e aviso |
| 4 | `/demo` | 1:00–1:25 | Sessão isolada, pedido manual de teste e botão “Rodar demonstração SYNTHETIC de um clique” (vai para `/care`) |
| 5 | `/spike.html` | 1:25–2:10 | Entrada real/labels, qualidade, evidência e estado de entrega |
| 6 | `/monitor` | 2:10–2:35 | Replay IMU SYNTHETIC, análise da janela e entrega |
| 7 | `/care` | 2:35–3:15 | Cobertura, incidente em tempo real, check-in, reconhecer, resolver |
| 8 | `/incidents/{id}` | 3:15–3:30 | Timeline: evidência, fusão, transições e ator |
| 9 | `/benchmark` | 3:30–3:50 | Rótulo SYNTHETIC, denominadores, erros e limitações |
| 10 | Fala final | 3:50–4:15 | Frase obrigatória do Nexus + exemplo; encerramento e limitações |

## Antes de gravar (checklist)

- [ ] Confirmar as regras finais na Submission guide (duração, formato, envio).
- [ ] Decidir a entrada real autorizada: **HV-01 ainda pendente**. O PRD §14 deixa em aberto
      se replay autorizado conta como "entrada real"; até confirmar, prefira uma gravação
      segura autorizada com consentimento (ex.: transição controlada para um colchonete,
      **sem queda física provocada** — PRD §2) registrada no manifesto.
- [ ] Abrir o navegador em janela limpa, sem abas com tokens/credenciais visíveis.
      Não mostrar DevTools com `localStorage` nem o conteúdo de `.env`.
- [ ] Deixar visível o banner "MODO TESTE · protótipo experimental · sem validação clínica".
- [ ] Não prometer prevenção, diagnóstico, detecção universal, 24/7 ou emergência real.
- [ ] Se usar a fixture sintética como apoio, dizer em voz alta que é SINTÉTICA.

## Onde aparece cada rótulo de entrada

| Tela | Rótulo | O que mostrar/dizer |
|---|---|---|
| `/` | selos `LIVE`, `REPLAY`, `SYNTHETIC` nos 3 passos | Explicar que toda entrada é rotulada |
| `/spike.html` | `InputModeBadge` + texto "Entrada REPLAY/SYNTHETIC/LIVE" no bloco de identidade da fonte; status "REPLAY · …" ou "LIVE · webcam" | Ao escolher vídeo: rótulo e proveniência vêm do **manifesto** (hash); arquivo fora do manifesto aparece como REPLAY de **fonte não verificada**. Webcam aparece como **LIVE** após permissão explícita |
| `/monitor` | selo no bloco "Entrada" (`SYNTHETIC`, `REPLAY` ou `LIVE`) + ID/proveniência | Fixture IMU sintética: selo **SYNTHETIC** e proveniência `manifest:synthetic-imu-impact-v1@sha256:…` |
| `/benchmark` | selo `SYNTHETIC` + "Entrada: SYNTHETIC" | Deixar claro que os cenários são sintéticos e não medem desempenho clínico |
| `/care` e `/incidents/{id}` | timeline mostra `input_mode` de cada evidência (`LIVE`/`REPLAY`/`SYNTHETIC`) | Ler o modo junto com a fonte e o detector |

## Estrutura obrigatória (4 seções)

### Seção 1 — O problema

- Tela inicial `/` (opcional) ou fala direta para a câmera.
- Quem é afetado: pessoa idosa que vive sozinha e cuidador familiar.
- Tarefa que enfrentam hoje: saber que houve um possível incidente, entender as evidências e
  se alguém recebeu/reconheceu o pedido — sem confundir "sem sinal" com "sem risco".
- Dizer: protótipo experimental, não é dispositivo médico, não substitui supervisão.

### Seção 2 — Passo a passo e uso do Nexus

- Mostrar rapidamente o repositório público e `git log --oneline` (sem abrir segredos).
- Contar como o Nexus (Nexus Auto) e o agente de código foram usados no desenvolvimento:
  ADRs, vertical slice, testes, correções da auditoria, documentação.
- Citar o modelo/agente escolhido conforme o painel do Nexus (ver `docs/BUILD_EVIDENCE.md`,
  ainda com campos `PENDENTE` — preencher antes de gravar).
- Não ler números de consumo/gasto em voz alta se o print privado não estiver redigido.

### Seção 3 — Demo funcionando com entrada real

Sequência sugerida de telas e ações (não corte para parecer mais rápido; corte só o tempo
morto):

1. **`/` (início):** mostrar o aviso de protótipo e a explicação em 3 passos; clicar em
   "Abrir a demonstração".
2. **`/demo`:** mostrar a sessão isolada criada sem login (sujeito fictício, sem dados
   pessoais). Opcional: clicar em "Pedir ajuda (teste, sem sensores)" e mostrar o incidente
   de teste criado.
3. **`/spike.html`:** (a) mostrar o status do modelo e o botão de webcam; (b) escolher o
   vídeo autorizado — ler em voz alta o rótulo **REPLAY** ou **SYNTHETIC** e a proveniência
   do manifesto; (c) ou habilitar a webcam (**LIVE**) e parar depois, mostrando que a câmera
   é liberada; (d) se aparecer evidência candidata, mostrar o estado de entrega ("recebida
   pelo servidor → incidente …" ou "FALHA NA ENTREGA" se o backend estiver fora). Não forçar
   detecção: se a entrada real não gerar candidato, dizer que é um resultado negativo honesto.
4. **`/care` (a partir do fluxo de um clique):** alternativa guiada — em `/demo`, clicar em
   “Rodar demonstração SYNTHETIC de um clique”: ele envia uma evidência visual e uma IMU
   SINTÉTICAS na mesma janela (fusão), abre `/care` com o incidente em CHECK_IN e a timeline
   mostra `fusion:candidate_pair` e os selos **SYNTHETIC**; “Reiniciar demo” limpa o estado.
   Deixar claro em voz alta que são dados SINTÉTICOS, não detecção real.
5. **`/monitor`:** escolher a fixture IMU sintética (`data/samples/synthetic-imu-impact.csv`,
   gerada por `npm run fixtures`). Mostrar o selo **SYNTHETIC**, a análise da janela
   (taxa efetiva, pico de aceleração/angular, recuperação) e a entrega. Opcional: mostrar
   também uma janela inválida (gap) como **INVALID** com motivo (RF07).
6. **`/care`:** mostrar a cobertura dos sensores (DISPONÍVEL/DEGRADADA/INDISPONÍVEL/SEM
   COBERTURA) e o incidente em tempo real. Demonstrar o ciclo: check-in de teste ("Estou
   bem" ou "Preciso de ajuda"), recebimento técnico automático no painel, "Reconhecer alerta"
   (dizer que não significa atendimento) e "Registrar resolução" com motivo.
7. **`/incidents/{id}`:** abrir a timeline completa: evidência (fonte, modo, detector,
   qualidade), fusão (regras usadas) e transições com ator, regra e horário.
8. **`/benchmark`:** mostrar o selo **SYNTHETIC**, denominadores (6 FALL / 6 ADL), matriz
   TP/FP/FN/TN, erros por cenário, comando de reprodução e limitações. Dizer que são
   cenários sintéticos e que não há dataset licenciado nem validação humana ainda.
9. (Opcional) **Cobertura degradada:** parar a câmera/aba do spike e mostrar no `/care` o
   estado mudar para INDISPONÍVEL/SEM COBERTURA enquanto o incidente continua aberto.

Não mostrar: token de sessão, `localStorage`, arquivo `.env`, prints de painel com dados
sensíveis não redigidos.

### Seção 4 — Recurso favorito do Nexus

- Dizer exatamente, **com voz humana** (narração gerada por IA é proibida): **"My favorite
  feature about Fireworks Nexus is…"** e completar com o recurso escolhido pelo responsável.
- Terminar com **um exemplo concreto da construção** (ex.: mostrar um commit/arquivo real e
  como o agente ajudou a implementar/corrigir), sem inventar números.

## Encerramento (obrigatório)

- Reforçar: protótipo experimental; **não é dispositivo médico**; sem validação clínica;
  nenhum contato real de emergência foi acionado; limitações em `docs/LIMITATIONS.md`.
- Mostrar o link público da demo (quando publicado pelo PO) e o repositório público.

## Pendências antes da gravação final

- HV-01 (entrada real autorizada atravessando pose → detector → evidência → incidente → /care).
- HV-08 (vídeo com narração humana conferido com a Submission guide).
- Preencher `docs/BUILD_EVIDENCE.md` (uso do Nexus, modelo/agente, screenshot privado).
- Confirmar duração/formato e passos de envio na Submission guide.
