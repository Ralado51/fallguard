# Backlog de validação humana

Validações que **só** podem ser feitas com pessoas reais ou entradas reais autorizadas.
Testes sintéticos não as substituem. Cada item tem protocolo, critério e evidência esperada,
para execução posterior. Nenhuma demonstração envolve queda física provocada (PRD §2).

Status: `pendente` · `em execução` · `executado (aguardando PO)` · `aceito pelo PO`.

| ID | RF | Status | O que validar | Protocolo | Critério de aceite | Evidência a registrar |
|---|---|---|---|---|---|---|
| HV-01 | RF02, G1 | pendente | Cadeia completa com entrada real: vídeo humano autorizado → pose → detector → evidência → incidente → /care | Gravar com consentimento uma **transição segura** (ex.: deitar-se rapidamente num colchonete, sem queda), registrar no manifesto e reproduzir em `/spike.html` | Evidência gerada com `input_mode` correto e incidente CANDIDATE visível no /care; uma atividade cotidiana (andar, sentar) **não** gera evidência | Gravação de tela, `event_id`, `incident_id`, commit, navegador/hardware |
| HV-02 | RF03 | pendente | Webcam real: processamento local, botão parar libera a câmera | Abrir `/spike.html`, habilitar webcam, DevTools > Network, parar | Nenhum upload de frames; indicador da câmera do sistema apaga ao parar | Captura do Network e do indicador |
| HV-03 | RF05 | pendente | Corpo inteiro real → ADEQUADO; pessoa cortada pela borda → DEGRADADO | Webcam a 2–3 m, depois aproximar até cortar o quadril | Estados e motivos mostrados conforme o critério | Gravação de tela |
| HV-04 | RF05 | pendente | **Só a mão na câmera → DEGRADADO** (nunca ADEQUADO) | Mão a ~20 cm da lente, várias posições, 30 s | 0 frames ADEQUADO | Gravação + contagem |
| HV-05 | RF14–RF16, F05 | pendente | Check-in compreensível pela persona idosa (fictícia, em teste) | Teste de tarefa moderado | Usuário entende "estou bem / preciso de ajuda" | Notas do teste |
| HV-06 | H03, RF11–RF12 | pendente | Cuidador identifica qual sensor falhou e o que isso significa | Teste de tarefa com /care em cobertura degradada | Identificação correta sem ajuda | Notas do teste |
| HV-07 | RF27 (P1) | pendente | Galaxy Watch real: IMU, timestamps, taxa efetiva | Sessão supervisionada em foreground | Taxa efetiva medida e reportada | Log de amostras |
| HV-09 | RF27 (firmware experimental) | pendente | Compilar/gravar `firmware/` em ESP32-C3 + MPU-6050 real: ligação (SDA GPIO4, SCL GPIO5, 0x68; sem GPIO8/9), features do contrato, NTP/`clock_state`, HTTPS com validação de certificado, heartbeat 2 s, botões e buzzer | Bancada com placa física, sessão de teste real e `secrets.h` preenchido | Compila? Conecta com TLS válido? Features coerentes com `contracts/imu-evidence.v1.json`? Nada declarado como funcionando sem esta validação | Log serial, captura do incidente/cobertura, commit |
| HV-08 | Vídeo (PRD v1.1) | pendente | Vídeo de submissão com narração humana e entrada real | Roteiro das 4 seções oficiais | Conferido com a Submission guide | Arquivo e link |
| HV-10 | RF29/RF30, i18n opcional | pendente | Revisão humana das traduções EN e compreensão do resumo determinístico pelo cuidador | Revisar `web/src/i18n/messages.ts` com falante de inglês; mostrar `/care` em pt-BR e EN a um cuidador (fictício, em teste) | Textos EN equivalentes aos avisos de protótipo/não é dispositivo médico; cuidador entende que o resumo é determinístico e não é IA nem diagnóstico | Notas da revisão + captura de tela fora do Git |
