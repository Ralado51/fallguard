# FallGuard Intelligence — Product Requirements Document

**Versão:** 1.1 · 16/12/2026 (v1.1 acrescenta apenas as regras oficiais do vídeo demo; nenhuma outra decisão foi alterada)  
**Responsável de produto:** Airton Justino (proposto)  
**Status:** proposta para aprovação; nenhuma implementação iniciada  
**Evento:** Fireworks Ultra-fast Buildathon · Indie · Nexus Auto (open + closed) · Claude Code (configuração pretendida, sujeita à aprovação da inscrição)  
**Prazo oficial:** 21/12/2026, 04h59 BRT (07h59 UTC). Meta interna: 20/12, 22h BRT.

> Detectar uma possível queda é apenas o começo. FallGuard reúne evidências, mostra o que consegue observar e acompanha se alguém recebeu o pedido de ajuda.

## 1. Resumo executivo

Uma pessoa idosa pode sofrer uma queda em casa enquanto está sozinha. O cuidador precisa saber que ocorreu um possível incidente, compreender as evidências disponíveis e acompanhar a resposta. Dispositivos de consumo detectam alguns eventos, mas uma única modalidade pode produzir alarmes indevidos ou perder eventos; além disso, a ausência de sinal pode ser confundida com ausência de risco.

FallGuard é um **protótipo experimental de identificação de possíveis quedas e coordenação de resposta**. Utiliza visão computacional local, dados inerciais de pulso e um motor determinístico que trabalha mesmo com modalidades ausentes, exibe cobertura e registra o ciclo de vida do incidente. O fluxo demonstrável é independente de LLM e não aciona serviços de emergência reais.

**Experiência central:** em menos de 60 segundos, um jurado pode processar uma atividade cotidiana ou um registro autorizado de queda simulada, visualizar as evidências, observar uma interrupção de sensor e reconhecer um alerta em uma tela de cuidador.

**Frase em inglês:** FallGuard is an experimental, privacy-conscious fall-event detection and response system that combines available sensor evidence, exposes monitoring gaps, and tracks whether a caregiver has acknowledged a possible incident.

## 2. Princípios, hipóteses e limites

| ID | Hipótese verificável | Evidência requerida |
|---|---|---|
| H01 | A análise temporal de postura distingue melhor alguns eventos de atividades cotidianas que a postura isolada | Comparação sobre a mesma amostra reservada |
| H02 | A fusão de evidências disponíveis pode melhorar a precisão dos alertas sem perda desproporcional de recall | Ablation test comparável e relatório de erros |
| H03 | Mostrar cobertura degradada é compreensível a um cuidador | Teste de tarefa: identificar qual sensor falhou e o que isso significa |
| H04 | O reconhecimento explícito do alerta fecha uma lacuna de comunicação | Demonstração de recebido versus reconhecido versus resolvido |
| H05 | Processamento local de vídeo é suficiente para demonstrar o cenário sem transmitir imagens | Inspeção de rede e teste de contrato |
| H06 | O Galaxy Watch pode coletar IMU de modo utilizável durante uma sessão controlada | Spike em hardware real, timestamps e taxa efetiva de amostragem |

Hipóteses não são resultados. Em caso de refutação, manter a evidência, explicar a limitação e rebaixar a alegação. Não prometer prevenção, predição clínica, detecção universal, funcionamento 24/7 ou segurança garantida. Nenhuma demonstração deve envolver quedas físicas provocadas. O produto não substitui dispositivos de emergência, assistência profissional nem recursos nativos do relógio.

## 3. Personas e JTBD

| Persona | Tarefa | Necessidade |
|---|---|---|
| Helena (fictícia), idosa que vive em casa | Pedir ajuda e confirmar se precisa de contato | Interação simples e acessível |
| Rafael (fictício), cuidador familiar | Saber que há um possível incidente e reconhecer o alerta | Informação objetiva, sem falsa certeza |
| Profissional de saúde | Revisar tendências e contexto, futuramente | Evidências rastreáveis, sem diagnóstico automático |
| Jurado | Entender e experimentar o benefício | URL pública, dados de demonstração, sem instalação ou cadastro |

Público inicial: cuidadores familiares de adultos mais velhos que vivem no domicílio. Não presumir validação de demanda nem interesse em pagar. Validação futura: entrevistas exploratórias com cuidadores, idosos e profissionais; consentimento, acessibilidade e avaliação ética antes de coleta de dados reais.

## 4. Objetivos e não objetivos

### Objetivos do MVP
- Identificar eventos **candidatos** a queda com dados visuais e IMU, em cenários experimentais.
- Diferenciar fonte disponível, degradada, indisponível e desconhecida.
- Exibir os sinais e razões determinísticas associados ao evento.
- Demonstrar alerta interno, confirmação e resolução com auditoria.
- Comparar detector visual, detector inercial e fusão sobre dados compatíveis.
- Disponibilizar experiência pública isolada por sessão, sem dados pessoais.
- Registrar evidência verificável de desenvolvimento com Nexus.

### Não objetivos
- Prever quando alguém cairá, emitir escores clínicos ou prescrever intervenções.
- Acionar SAMU, telefonia, polícia ou contatos reais, nem fazer triagem de lesões.
- Monitorar residência real continuamente ou garantir entrega de alertas em emergência.
- Reproduzir ou desativar detecção nativa Samsung; depender de API não confirmada.
- Identificar pessoas automaticamente por rosto; gravar áudio ou vídeo privado.
- Desenvolver hardware, radar, aplicativo iOS, marketing comercial ou integração hospitalar.
- Criar arquitetura de microserviços, enxame em runtime ou dependência de LLM no caminho crítico.

## 5. Escopo e prioridades

| ID | Prioridade | Entrega |
|---|---|---|
| M01 | P0 | Demo pública com cenários claramente identificados (dados gravados, sintéticos ou ao vivo) |
| M02 | P0 | Pose Landmarker local em vídeo autorizado; webcam opcional controlada |
| M03 | P0 | Replay IMU de pulso de dataset com licença e proveniência verificadas |
| M04 | P0 | Detectores independentes + late fusion em registros temporalmente associados |
| M05 | P0 | Cobertura: disponibilidade, qualidade e staleness por modalidade |
| M06 | P0 | Pedido de ajuda, confirmação do usuário, alerta de teste, reconhecimento e resolução |
| M07 | P0 | Timeline e evidências com origem, timestamps e versão das regras |
| M08 | P0 | Benchmark reproduzível e relatório de limitações |
| M09 | P0 | Isolamento de sessão, minimização, testes de rede e acesso |
| M10 | P0 | Entrega do Buildathon: repo, vídeo, uso Nexus, documentação e URL |
| M11 | P1 | Coleta IMU real via Wear OS, primeiro em sessão supervisionada |
| M12 | P1 | Canal relógio–Android com fila e deduplicação experimental |
| M13 | P1 | Classificador leve (ex. Random Forest), se houver dados/licenças e tempo |
| M14 | P1 | Resumo assíncrono por IA a partir de evidências estruturadas |
| M15 | P2 | Persistência offline e sincronização avançada, testes de bateria/longa duração |
| M16 | P2 | Pesquisa de alterações funcionais, near-falls, avaliação de risco e prevenção com profissional |

**Decisão de corte:** o relógio real é diferencial desejável, não bloqueador da demonstração. O P0 terá replay IMU e vídeo autorizado, sem fingir aquisição ao vivo. Se não houver dataset pareado licenciado, apresentar as modalidades independentes e uma integração explicitamente sintética, sem alegar ganho de fusão validado.

## 6. Jornada e fluxos

### F01 — Demo do jurado
1. Abrir o link e selecionar cenário sem login (sessão de teste isolada).
2. Ver explicação curta: atividade normal, possível queda ou cobertura degradada.
3. Executar replay autorizado ou habilitar webcam após ação explícita.
4. Visualizar evidências, modalidade, qualidade e estado.
5. Se houver candidato, registrar check-in de demonstração.
6. Escolher resposta do usuário ou simular ausência de resposta.
7. Abrir painel de cuidador; reconhecer recebimento; registrar resolução.
8. Inspecionar timeline, fonte e limitações; reiniciar cenário sem afetar outra sessão.

### F02 — Pedido manual de ajuda
Disponível mesmo sem detector, sem câmera e sem IMU. Cria incidente de teste explicitamente solicitado; não depende de confirmação de um algoritmo. Se offline, indicar falha de entrega, não exibir confirmação falsa.

### F03 — Atividade cotidiana
A sequência temporal pode gerar evidência candidata, mas ausência de sustentação suficiente não gera alerta definitivo. Exibir o motivo e o estado de cobertura. Não rotular pessoa como segura.

### F04 — Perda de cobertura
Heartbeat de uma modalidade deixa de chegar ou dados tornam-se inválidos. Estado degradado; outra modalidade continua operando. Se ambas indisponíveis, mostrar ausência de observação. Não apagar nem resolver incidentes abertos.

### F05 — Confirmação e resolução
- Usuário pode indicar que está bem, solicitar ajuda ou não responder.
- Resposta 'estou bem' registra relato; não prova ausência de lesão.
- Cuidador reconhece recebimento; isso não significa atendimento.
- Resolução exige ação explícita e motivo de teste; manter histórico.
- Não mesclar nem cancelar incidentes por resposta tardia de um sensor. Política determinística e trilha de auditoria.

## 7. Requisitos funcionais e critérios de aceite

| ID | Prioridade | Dado / Quando | Então (aceite observável) |
|---|---|---|---|
| RF01 | P0 | Visitante abre demo pública | Inicia sessão isolada sem fornecer nome, telefone ou conta |
| RF02 | P0 | Seleciona replay autorizado | Processa entrada original; exibe ID, fonte e modo replay; não executa roteiro que força resultado |
| RF03 | P0 | Webcam autorizada | Processa frames localmente; não os envia ao backend; botão parar libera a câmera |
| RF04 | P0 | Permissão negada/câmera ausente | Exibe motivo compreensível e permite replay |
| RF05 | P0 | Landmarks com qualidade insuficiente | Estado visual degradado; nenhum dado ausente é convertido em sinal de normalidade |
| RF06 | P0 | Série IMU válida | Normaliza unidade e timestamp, exibe sinal e gera evidências versionadas |
| RF07 | P0 | IMU possui gaps ou unidade desconhecida | Rejeita ou marca a janela como inválida; registra motivo |
| RF08 | P0 | Evidências de mesma sessão, sujeito e janela compatível | Motor avalia late fusion e registra quais regras foram usadas |
| RF09 | P0 | Sem identidade/associação temporal confiável | Não correlaciona as modalidades como se pertencessem à mesma pessoa |
| RF10 | P0 | Dados de um sensor divergem | Mantém evidências e incerteza; não cancela alerta automaticamente por um único sinal contrário |
| RF11 | P0 | Modalidade perde heartbeat | Interface mostra degradada/indisponível conforme janela configurável |
| RF12 | P0 | Ambas modalidades indisponíveis | Interface mostra 'sem cobertura'; incidente existente permanece aberto |
| RF13 | P0 | Usuário pede ajuda manualmente | Cria incidente de teste sem depender de sensores |
| RF14 | P0 | Evento candidato atende regra de check-in | Exibe solicitação de confirmação e registra horário |
| RF15 | P0 | Usuário confirma necessidade de ajuda ou timeout de demo | Aplica política de alerta de teste; nenhum contato real é acionado |
| RF16 | P0 | Usuário responde que está bem | Registra resposta, aplica política versionada e registra encerramento se cabível |
| RF17 | P0 | Painel recebe alerta | Estado 'recebido' apenas após confirmação técnica; mostra origem e motivo |
| RF18 | P0 | Cuidador reconhece alerta | Registra ator de sessão e horário; não marca atendimento automaticamente |
| RF19 | P0 | Cuidador registra resolução | Acrescenta motivo e timestamp; preserva evidências anteriores |
| RF20 | P0 | Mesmo evento entregue duas vezes | Processa idempotentemente; sem alerta duplicado |
| RF21 | P0 | Evento chega atrasado | Registra atraso; não regride estado já reconhecido ou resolvido |
| RF22 | P0 | Backend/stream indisponível | Mostra estado de comunicação indisponível; nenhuma entrega falsa; replay local ainda identificável |
| RF23 | P0 | Usuário revisa incidente | Timeline mostra dados observados, ausência de sinais, regra, versão e ação humana |
| RF24 | P0 | Jurado reinicia demo | Limpa sessão própria e não altera sessões de outros usuários |
| RF25 | P0 | Usuário de sessão A tenta consultar B | Acesso negado; IDs não bastam para autorização |
| RF26 | P0 | Benchmark executado | Produz métricas, denominadores, configurações, splits e falhas reproduzíveis |
| RF27 | P1 | Relógio real conectado | Captura IMU, identifica modo LIVE e informa amostragem efetiva, sem alegar 24/7 |
| RF28 | P1 | Transporte relógio–celular é interrompido | Evento fica pendente conforme fila experimental; confirmação após entrega, sem duplicata |
| RF29 | P1 | LLM indisponível ou retorna campo não suportado | Fluxo crítico permanece íntegro; resumo omitido ou determinístico; sem ação do LLM |
| RF30 | P1 | Resumo de IA exibido | Contém somente fatos estruturados, referências internas de evidência e limites |

## 8. Arquitetura técnica de referência

- Web: React/TypeScript/Vite, MediaPipe Tasks Vision com Web Worker quando viável; assets fixados e versionados.
- Backend: FastAPI modular (gateway, coverage, detection, fusion, incidents, alerts, benchmark); PostgreSQL. SSE para atualizar dashboard.
- Android P1: Kotlin + SensorManager (accelerometer, gyroscope); Wear OS Data Layer; teste de sessão foreground; fila local e ACK aplicativo, não confiar em entrega do transporte.
- ML: baseline determinístico e features temporais; NumPy/scikit-learn somente se necessário.
- Deploy: Docker Compose, HTTPS, infraestrutura nova e isolada; configuração por ambiente, segredos fora de Git.
- LLM opcional: processamento assíncrono, somente dados autorizados de demonstração; contrato de saída validado. Nexus é exigido para o desenvolvimento, não para a decisão crítica em runtime.

```mermaid
flowchart TD
  A[Webcam ou vídeo autorizado] --> B[Pose local]
  C[Replay IMU ou relógio P1] --> D[Detector inercial]
  B --> E[Gateway de evidências]
  D --> E
  E --> F[Motor determinístico de cobertura e fusão]
  F --> G[Ledger de incidentes]
  G --> H[Alertas de teste e ACK]
  H --> I[Dashboard cuidador]
  G --> J[Resumo opcional de IA]
  J --> I
```

A detecção candidata local pode continuar durante indisponibilidade de rede. A visualização central e o reconhecimento remoto dependem de conexão. Não prometer que o alerta remoto foi entregue offline.

### 8.1 Detectores
- Visual: inclinação do tronco, movimento relativo de quadril, mudança temporal da pose, duração, referência de piso calibrada, visibilidade/qualidade dos landmarks. Piso não é inferido com certeza a partir de uma câmera monocular.
- IMU: magnitude, energia, velocidade angular, variação e recuperação em janelas; unidades m/s² e rad/s; frequência efetiva observada. Não transferir limiares de cintura para pulso automaticamente.
- Late fusion: associar apenas eventos com mesma sessão e identidade conhecida, janela temporal compatível, qualidade válida e origem explicitada. Pesos e limiares configuráveis; fatores fixados antes do teste final. Sinais ausentes são unknown, não zero.
- Não utilizar probabilidades clínicas. Se houver score, rotular como score experimental não calibrado.
- Não condicionar pedido de ajuda manual à classificação ou consenso de sensores.

### 8.2 Estados independentes

**Cobertura por modalidade:** UNKNOWN → AVAILABLE → DEGRADED → UNAVAILABLE → AVAILABLE (nova evidência válida). Avaliar por heartbeat, integridade e qualidade; timestamps locais e do servidor. Timeout inicial de engenharia: heartbeat a cada 2 s, stale após 6 s, unavailable após 12 s; valores de demo, sujeitos a validação, nunca parâmetros clínicos.

**Incidente:** CANDIDATE → CHECK_IN → ALERT_PENDING → ALERT_SENT → RECEIVED → ACKNOWLEDGED → RESOLVED. Uma confirmação de que está bem pode conduzir CHECK_IN → RESOLVED com motivo. Pedido manual pode iniciar ALERT_PENDING. Falha de envio mantém estado pendente ou delivery_failed visível; não forçar transições. Recebimento e reconhecimento são fatos distintos. Eventos tardios não reabrem ou resolvem automaticamente. Timeout de check-in de demo: configurável, padrão 10 s para apresentação, não recomendação para situações reais.

### 8.3 Contrato de evidências v1 (exemplo fictício, não código implementado)

```json
{
  "schema_version": "1.0",
  "event_id": "evt-demo-0001",
  "session_id": "session-demo-01",
  "subject_ref": "subject-demo-01",
  "source": "VISION",
  "input_mode": "REPLAY",
  "source_id": "sample-001",
  "observed_at": "2026-12-15T13:00:00Z",
  "received_at": "2026-12-15T13:00:01Z",
  "sequence": 42,
  "quality": {"state": "VALID", "reasons": []},
  "kind": "POSSIBLE_POSTURE_TRANSITION",
  "features": {"trunk_orientation": "near_horizontal", "tracking_state": "adequate"},
  "detector_version": "rules-v1",
  "provenance_ref": "manifest-demo-001"
}
```

Campos obrigatórios: ID único, versão, sessão, sujeito pseudônimo de demo, fonte, modo, data de observação e recebimento, sequência, qualidade, tipo, versão do detector, proveniência. Modo: LIVE, REPLAY, SYNTHETIC; fonte: VISION, IMU, USER, CAREGIVER, SYSTEM. Rejeitar payloads incompatíveis e imagens brutas; limitar tamanho. Para replay, associar por tempo relativo ao início do registro, não por horário de upload. Para live, medir desvio entre relógios e degradar associação quando incerto. Idempotência por (session_id,event_id); roles e sessão validados no servidor.

### 8.4 Contrato de incidentes
Campos: incident_id, session_id, subject_ref, status, source_event_ids, rule_version, policy_version, coverage_snapshot, reasons, created_at, updated_at, delivery_status, actor_type, resolution_reason, audit_version. Registro de transições append-only; mutação concorrente por versão/compare-and-set, rejeitando transição inválida.

### 8.5 API planejada
| Método | Rota | Responsabilidade |
|---|---|---|
| POST | /v1/demo/sessions | Criar sessão de demonstração e credencial efêmera |
| POST | /v1/evidence | Validar e ingerir evidência idempotente |
| POST | /v1/coverage/heartbeat | Atualizar estado da modalidade |
| GET | /v1/coverage | Obter cobertura atual |
| POST | /v1/incidents/manual | Solicitar ajuda em modo teste |
| GET | /v1/incidents | Listar incidentes próprios |
| GET | /v1/incidents/{id}/timeline | Ler evidências e transições |
| POST | /v1/incidents/{id}/check-in | Registrar resposta do usuário |
| POST | /v1/incidents/{id}/receipt | Confirmar recebimento técnico |
| POST | /v1/incidents/{id}/ack | Registrar reconhecimento do cuidador |
| POST | /v1/incidents/{id}/resolve | Registrar resolução, motivo e versão |
| GET | /v1/events/stream | SSE por sessão; reconectar e recuperar snapshot |
| DELETE | /v1/demo/session | Encerrar e limpar dados de demonstração |

Contratos definitivos via OpenAPI. Validar autorização em cada operação e distinguir roles de demonstração. Não usar ID de sessão fornecido pelo cliente como única autenticação.

## 9. Dados e avaliação

### 9.1 Fontes candidatas
| Dataset | Uso | Restrição/risco |
|---|---|---|
| UP-Fall | Fusão pareada e pose/IMU em mesma aquisição | Quedas simuladas, licenças/acesso a confirmar |
| UR Fall | Baseline visual | Pequeno, uso e redistribuição a verificar |
| FallAllD | Pulso e outras posições | Acesso IEEE DataPort; conferir condições |
| UMAFall | IMU em múltiplas posições | Licença do arquivo e adaptações a verificar |
| SisFall | Baseline cintura | Não equivale ao sinal do pulso |
| KFall | Pesquisa de início do evento | Não utilizar para promessa de predição |
| FARSEEING | Validação futura em quedas reais | Acesso mediante solicitação |

Registrar manifesto com origem, URL/DOI, versão, licença, autorização de uso/redistribuição, hash, modalidade, posição, frequência, participantes (IDs pseudônimos), rótulo e split. Não versionar datasets brutos nem publicar amostras cuja licença não permita redistribuição. Se licença impedir demo pública, usar fixtures sintéticas declaradas e capturas de atividades seguras autorizadas; avaliar dados de pesquisa localmente quando permitido.

### 9.2 Protocolo
1. Inventariar dados e rotular evento versus atividade cotidiana.
2. Separar por participante antes de segmentar; nenhum incidente em splits distintos.
3. Ajustar thresholds no treino/validação; congelar antes de teste.
4. Avaliar IMU-only, vision-only e fusion em mesma população/eventos pareados, com protocolo idêntico; explicitar quando essa comparação não é possível.
5. Deduplicar múltiplas janelas como um evento; definir matching temporal antes do teste.
6. Reportar TP, FP, FN, denominadores, precisão, recall, F1 e erros por classe. Não comparar diretamente algoritmos testados em amostras incompatíveis.
7. Separar quedas simuladas, registros reais (se autorizados), dados sintéticos e atividades normais ao vivo. Não inferir desempenho real clínico.
8. Registrar latência end-to-end e taxa de falsos alertas por hora apenas com duração observada. Reportar hardware/navegador.
9. Salvar resultado, configuração, commit, seed, manifesto e comando para reproduzir. Proibir números fabricados.

| Métrica | Meta interna (não clínica) | Forma de evidência |
|---|---|---|
| Fluxo completo | 100% dos cenários de aceite P0 determinísticos passam | Teste automatizado + gravação |
| Tempo até valor | Até 60 s em demo pré-configurada | 3 execuções cronometradas |
| Latência de UI | P95 até 2 s do candidato recebido até atualização em ambiente de teste | Telemetria; exclui janela de confirmação |
| Idempotência | 0 alertas duplicados em teste de repetição | Teste de API |
| Privacidade de vídeo | 0 uploads de frames na inspeção | DevTools/teste de rede |
| Isolamento | 100% dos testes de acesso entre sessões bloqueados | Teste de integração |
| Cobertura | Todos os cenários de perda de sensor transitam corretamente | Teste de relógio virtual |
| Desempenho detector | Medir sem impor número clínico; comparar a baseline | Relatório com TP/FP/FN |
| Bateria Wear OS | Medir se hardware disponível | Protocolo e observações, sem extrapolar 24 h |

A meta de latência e o tempo de demo são objetivos de engenharia, não garantias de segurança.

## 10. Segurança, privacidade e UX

- Sinal de cobertura é separado da presença de incidente; 'nenhum incidente identificado' não significa 'pessoa segura'.
- Nenhuma câmera ativa sem permissão explícita. Desligar e liberar mídia ao terminar. Não solicitar áudio. Não gravar vídeo bruto. Não coletar dados clínicos no ambiente público.
- Dados derivados podem ser pessoais; quando vinculados à saúde, avaliar LGPD e base legal antes de piloto. Consentimento específico na eventual coleta de pesquisa; revisão profissional/regulatória antes de alegações médicas.
- Demo: pessoas fictícias, dados autorizados/sintéticos; sessão efêmera, limpeza automática proposta em até 24 h; exclusão manual; logs minimizados e sem segredos.
- TLS, limitação de tamanho/taxa, credenciais efêmeras, proteção cross-session, controle de acesso, CORS restrito, dependências fixadas, segredo apenas servidor; não publicar tokens ou dados Nexus.
- LLM não altera estado, não faz classificação crítica, não interpreta lesão nem aciona socorro. Validação de saída, limite de custo e fallback.
- Acessibilidade: texto legível, contraste, foco por teclado, rótulos, sinais não dependentes só de cor; botões de alto destaque.
- Interfaces: /demo (entrada e experimentos), /monitor (sensores), /care (alertas), /incidents/{id} (timeline/evidências), /benchmark (resultados). Todas indicam modo de teste. Demo de cuidador sem envio externo.
- Nenhuma simulação implica que assistência física ocorreu. Não desativar recursos nativos de segurança do relógio.

## 11. Plano de entrega e gates

| Data BRT | Marco | Gate / contingência |
|---|---|---|
| 15/12 | Congelar P0, validar licença, conectar Nexus, spike câmera/replay | G0: fonte autorizada e captura funcional; confirmar aprovação no evento |
| 16/12 | Vertical slice: entrada → evidência → incidente → cuidador | G1: demo real com input, mesmo que interface simples |
| 17/12 | Fusão, coverage, estados e casos de falha; spike Watch | G2: se Watch instável, congelar P1; se dados pareados indisponíveis, declarar fusão sintética |
| 18/12 | Benchmark, autorização, idempotência, testes | G3: sem métricas inventadas; risco crítico bloqueia publicação |
| 19/12 | Interface, regressão, acessibilidade, deploy e gravação preliminar | G4: nova sessão pública funciona e links acessíveis |
| 20/12 | Freeze, vídeo, documentação, verificação Nexus, submissão até 22h | G5: arquivo timestamped, links, repositório e recibo; prazo oficial 21/12 04h59 |

Se não houver aprovação da inscrição ou acesso a Nexus, não presumir elegibilidade; consultar organizadores. Sem P0 concluído, cortar P1 e simplificar interface; nunca mascarar falhas. Se calendário mudar, verificar fonte oficial.

## 12. Definition of Done e plano de testes

- [ ] RF01–RF26 com evidência verificável; falhas documentadas e bloqueadores resolvidos.
- [ ] Atividade cotidiana e evento de dataset executados por pipeline real.
- [ ] Cenário de modalidade ausente, desconexão e ausência total de cobertura.
- [ ] Pedido manual, resposta do usuário, timeout de teste, reconhecimento e resolução separados.
- [ ] Retries, eventos duplicados, fora de ordem, concorrência e reconexão SSE.
- [ ] Negação de permissão, perda de rastreamento, parada de câmera.
- [ ] Isolamento de duas sessões; inspeção de rede sem vídeo; sem dados pessoais.
- [ ] Benchmark com splits por pessoa e métricas/denominadores, incluindo resultados negativos.
- [ ] Teste de URL pública em nova sessão; instruções de replay e modo explicitamente visíveis.
- [ ] Evidências de uso Nexus; licenças e contribuições anteriores declaradas; sem credenciais.
- [ ] Vídeo com narração humana (sem voz gerada por IA), cobrindo as quatro seções oficiais: problema, passo a passo com uso do Nexus, demo com entrada real e a frase do recurso favorito do Nexus com exemplo da construção; incluir limite material e ausência de validação clínica.
- [ ] Duração e formato do vídeo conferidos na Submission guide.
- [ ] TAG/commit final e registro da submissão; nenhum deploy pós-freeze que altere artefato julgado sem autorização.

## 13. Handoff para Claude Code/Nexus — documentação, não iniciar execução

Ao receber autorização explícita, começar por: ADRs de captura/fusão/privacidade; manifesto de datasets; contratos OpenAPI e matriz RF→testes; vertical slice de replay antes do módulo nativo. Tarefas independentes: web/pose, backend/safety, dataset/benchmark, teste/privacidade, spike Wear OS. Cada mudança deve ser pequena, testável e acompanhada de evidência. Não reutilizar produto anterior como submissão nova. Não iniciar trabalho nem commits até comando do responsável.

Artefatos futuros propostos: README, docs/PRD.md, docs/ADR/, docs/THIRD_PARTY.md, docs/BUILD_EVIDENCE.md (sem prova privada), docs/LIMITATIONS.md, docs/EVALUATION.md, OpenAPI, migrations, testes, compose, manifesto amostras autorizadas. Provas privadas Nexus mantidas fora de Git.

## 14. Narrativa e submissão

**Hook:** “A fall alert is not enough if no one knows whether the system could see the event or whether help was notified.”

Demo: atividade normal → registro de possível queda → análise por modalidade → perda de cobertura → alerta de teste reconhecido → timeline. Mostrar aquisição real do relógio apenas se funcionar; replay deve estar rotulado. Explicar ausência de validação clínica e que nenhuma emergência real foi acionada.

### Regras oficiais do vídeo demo (fonte: página What to submit do evento, consultada em 16/12/2026)

- O vídeo deve mostrar o projeto funcionando com uma **entrada real** e o resultado.
- Deve incluir uma **pessoa falando** e explicando o projeto. **Narração gerada por IA é proibida e torna a entrega inelegível.** A pessoa pode falar na própria língua nativa.
- Seções obrigatórias:
  1. **O problema:** para quem é o projeto e qual tarefa a pessoa enfrenta hoje.
  2. **Passo a passo:** o que foi construído, como foi projetado e como o Nexus foi usado com o agente de código e a opção de modelo escolhida.
  3. **Demo funcionando:** executar o projeto na tela com uma entrada real.
  4. **Recurso favorito do Nexus:** dizer a frase "My favorite feature about Fireworks Nexus is…" e terminar com um exemplo da construção.
- **Não constam nessa página** (consultar as páginas Key dates, Rules and eligibility e Submission guide antes da entrega): duração e formato do vídeo, regras do repositório, detalhes do print de uso do Nexus, texto de descrição, passos de envio no HackerSquad e verificação.
- **Ponto em aberto (sem decisão):** confirmar se um replay de registro autorizado conta como "entrada real". Até confirmar, o roteiro do vídeo deve prever uma entrada que não dependa dessa interpretação.

Requisitos do evento confirmados em 15/12/2026: projeto novo dentro da janela; repositório público; vídeo pelo HackerSquad; equipe/track/modelo/agente; uso significativo e verificável de Nexus; screenshot privado redigido com modelos, consumo/gasto quando visível e economia estimada; contribuição do Nexus descrita. Métricas de tokens/gasto/economia não recebem pontos no julgamento. Critérios finais/pesos e detalhes do vídeo ainda pendentes na consulta. Confirmar elegibilidade e aprovação individual.

## 15. Riscos e decisões abertas

| Risco | Resposta |
|---|---|
| Dataset com restrição ou download demorado | Verificar termos no início; trocar fonte; jamais redistribuir sem permissão |
| Wear OS background/bateria/transporte | Limitar P1 a sessão foreground; testar hardware e usar replay como fallback |
| Desalinhamento temporal entre sensores | Não fundir quando associação não for confirmada; audit trail |
| Falsos negativos/positivos | Relatar, não ocultar; preservar ação manual e explicitar evidências insuficientes |
| Generalização para idosos | Não reivindicar precisão clínica; futuro piloto com profissionais e avaliação ética |
| Jurado sem câmera ou permissão | Replay de entrada autorizada acessível sem recursos externos |
| IA alucinando | LLM não crítico; validação e fallback |
| Falha de comunicação | Indicar indisponibilidade; sem entrega presumida |
| Tempo insuficiente | Priorizar vertical slice P0; cortar P1 |
| Regulação | Validar enquadramento antes de uso comercial/médico |
| Aprovação Nexus/contest | Confirmar via painel; manter prova privada e ticket se necessário |

**Decisões a confirmar:** nome definitivo, modelo exato do relógio e disponibilidade física, aprovação e acesso Nexus, licença e disponibilidade de datasets pareados, política definitiva de retenção e hospedagem, opção de LLM runtime. Stack, persona e metas de demo foram propostas pelo autor deste PRD; não constituem requisitos clínicos.

## 16. Referências essenciais

- Fireworks: https://ultra-fast-buildathon.fireworks.ai/rules e https://ultra-fast-buildathon.fireworks.ai/what-to-submit (consultadas em 15/12/2026).
- OMS, Falls: https://www.who.int/news-room/fact-sheets/detail/falls
- Bagalà et al., desempenho em quedas reais: https://doi.org/10.1371/journal.pone.0037062
- Broadley et al., metodologia de avaliação: https://pmc.ncbi.nlm.nih.gov/articles/PMC6068511/
- World Guidelines for Falls Prevention: https://doi.org/10.1093/ageing/afac205
- Yasmin et al., fusão inercial: https://doi.org/10.3390/s25175249
- Revisão de tecnologia de detecção e prevenção: https://pmc.ncbi.nlm.nih.gov/articles/PMC12943967/
- UP-Fall: https://doi.org/10.3390/s19091988
- UR Fall: https://www.fenix.ur.edu.pl/~mkepski/ds/uf.html
- SisFall: https://doi.org/10.3390/s17010198
- UMAFall: https://figshare.com/articles/dataset/UMA_ADL_FALL_Dataset_zip/4214283
- FARSEEING: https://doi.org/10.1186/s11556-016-0168-9
- MediaPipe: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker
- Android sensors: https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview
- Wear OS Data Layer: https://developer.android.com/training/wearables/data/client-types
- Samsung Health Sensor SDK: https://developer.samsung.com/health/sensor/guide/introduction.html
- LGPD: https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
- Anvisa, SaMD: https://www.gov.br/anvisa/pt-br/centraisdeconteudo/publicacoes/produtos-para-a-saude/manuais/software-como-dispositivo-medico-perguntas-e-respostas

**Limite do documento:** requisitos propostos após discovery bibliográfico; não representa implementação, validação clínica, auditoria de código, licença verificada ou confirmação de hardware. Nenhuma medição ou entrevista foi realizada nesta etapa.
