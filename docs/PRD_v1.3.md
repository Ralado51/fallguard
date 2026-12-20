# FallGuard — PRD v1.3 (estado em 20/12/2026)

20/12/2026 · Product Owner

## Visão e posicionamento

O FallGuard é um protótipo experimental que identifica possíveis quedas, avisa quem cuida e mostra quando o monitoramento deixa de funcionar. Este PRD v1.3 consolida o estado do produto em 20/12/2026, depois das releases rc11 a rc33; o PRD v1.1 continua como baseline histórico e o PRD v1.2 como referência das frentes técnicas.

**Motivação.** Cleusa tem 73 anos e mora sozinha; é mãe da Raquel, da equipe, e autorizou contar sua história. A pergunta: se ela cair e não alcançar o celular, como a família vai saber? A Cleusa não usou o protótipo; a demonstração leva o nome dela e usa registros de testes feitos pela equipe.

**Problema.** Detectores de queda falham em silêncio: o relógio fica no carregador, o celular na mesa, a câmera perde a conexão. Para o cuidador, nenhum alerta parece tranquilidade, mas pode ser só falta de sinal.

**Proposta de valor.**

- Mostra a cobertura: quais aparelhos estão observando e quando param. Ausência de sinal nunca é “tudo bem”.
- Combina sinais de vários aparelhos (celular, câmera, placa própria, relógio) e explica cada decisão.
- Fecha o ciclo com uma pessoa: avisa por WhatsApp e e-mail e registra recebido ≠ visto ≠ resolvido.
- Respeita a privacidade: a câmera analisa a postura no aparelho; nenhuma imagem vai ao servidor.

**Público.** Família e cuidadores de idosos que moram sozinhos (usuário do painel) e a pessoa acompanhada (usa os aparelhos, não o painel).

**O que o FallGuard não é.** Não é dispositivo médico, não tem validação clínica, não previne quedas, não substitui supervisão humana e não aciona serviços de emergência.

## Arquitetura

Cada sinal passa por quatro camadas até chegar a quem cuida:

```
1. Pessoa acompanhada
   Celular (navegador e app Android) · câmera ambiente (pose no aparelho)
   Placa FallGuard Edge com botões de ajuda · relógio Wear OS
        ↓
2. Fusão multimodal
   Gateway v2 com contratos versionados, validação e idempotência
   Agentes de cobertura e de fusão com rastros gravados
        ↓
3. FallGuard Intelligence
   Confirmação com a pessoa, regra de alerta, incidente com linha do tempo
   Mobilidade e tendências (experimental) · resumo do incidente
        ↓
4. Cuidador
   Painel: Diário, Insights, Sensores, incidente com "Como o FallGuard decidiu"
   Avisos por WhatsApp e e-mail · recebido ≠ visto ≠ resolvido
```

Cada camada pode funcionar com qualquer combinação de aparelhos; quando um deles para, a camada 2 registra a falta de cobertura e o cuidador vê isso no painel. Stack: React/TypeScript e MediaPipe no navegador; FastAPI e PostgreSQL 16 com LISTEN/NOTIFY e SSE; firmware ESP32-C3; apps Kotlin para Android e Wear OS.

## Requisitos e status

Os 26 requisitos P0 estão implementados e validados tecnicamente; o PO aceitou em 20/12 os requisitos que dependiam dele (status 6), com base em testes reais da equipe; os que dependem de dataset licenciado, de pessoas fora da equipe ou de decisão de provedor continuam abertos. Escala: 1 não iniciado · 2 em desenvolvimento · 3 implementado · 4 validado tecnicamente · 5 aguardando validação humana · 6 aceito pelo PO. Fonte: docs/TRACEABILITY.md na main a2e07d4; evidência real do dia 20/12 registrada pelo PO.

| Grupo | Requisitos | Pri | Status | Evidência real | Pendência |
| --- | --- | --- | --- | --- | --- |
| Sessão de teste e papéis | RF01, RF24, RF25 | P0 | 6 | Sessões de 30 dias em uso | Política de retenção definitiva |
| Captura e privacidade (pose local, replay, rótulos) | RF02–RF05 | P0 | 6 | Testes reais da equipe (19–20/12) | — |
| Movimento (IMU) e validação | RF06, RF07 | P0 | 6 | Celular pelo navegador | Dataset real (G0) |
| Fusão tardia e divergência | RF08–RF10 | P0 | 6 | Testes reais da equipe com várias fontes (20/12) | — |
| Cobertura e “sem cobertura” | RF11, RF12 | P0 | 6 | Placa (17/12), celular app (20/12) | — |
| Pedido de ajuda e confirmação | RF13–RF16 | P0 | 6 | Pedidos pelo painel | Botões físicos da placa |
| Ciclo recebido ≠ visto ≠ resolvido | RF17–RF19, RF21, RF23 | P0 | 6 | Uso pelo PO | — |
| Idempotência e tempo real | RF20, RF22 | P0 | 6 | PostgreSQL real nos testes; validado pelo PO | — |
| Benchmark sintético | RF26 | P0 | 4 | 12 cenários sintéticos | Dataset real licenciado |
| Placa FallGuard Edge | RF27 | P1 | 3 | Wi-Fi, NTP e sinal de vida (17/12) | Impacto real e botões (HV-09) |
| Fila offline no cliente | RF28 | P1 | 4 | — | Teste com queda de rede real |
| Resumo do incidente | RF29 | P1 | 3 | Resumo determinístico no ar | Revisão humana |
| Camada de IA | RF30, RF38 | P1 | 3 | Desligada (FG\_LLM\_ENABLED=0) | Decisão de provedor (Q10) |
| App Android | RF31 | P1 | 4 | Instalado no Galaxy A36, pareado por QR e enviando (20/12) | Registrar HV-11 |
| Fusão multissensor v2 | RF32 | P1 | 6 | Testes reais da equipe com várias fontes (20/12) | — |
| Cobertura adaptativa v2 | RF33 | P1 | 6 | Aparelhos reais no painel (20/12) | — |
| Mobilidade (escadas, marcha, tendências) | RF34–RF36 | P1 | 4 | Sintético | Pessoas reais (HV-12) |
| App Wear OS | RF37 | P1 | 4 | Instalado no Galaxy Watch7 (20/12) \[coleta a confirmar\] | HV-07 |
| Avisos por e-mail e WhatsApp | sem RF | P0 de produto | 4 | E-mail e WhatsApp sandbox recebidos (19/12) | WhatsApp pelo sistema após rc25 |
| Camada técnica visível (agentes, /technology) | sem RF | P1 | 4 | No ar desde rc31 | Revisão do PO |
| Geointeligência | sem RF | P2 | 4 | Provedor simulado, desligada | Chamada real (Q11) |

## Decisões do PO (19 e 20/12/2026)

Estas decisões ainda não estão registradas em docs/PO\_DECISION\_v1.2.md; precisam entrar lá como adendo.

| Data | Decisão | Release |
| --- | --- | --- |
| 19/12 | v1.2 é a versão principal; v1.1 fica como baseline estável e não é alterada | — |
| 19/12 | Avisos fora da tela por e-mail (SMTP Hostinger) e WhatsApp (sandbox 360dialog); Meta, Twilio e Nvoip descartados | rc16–rc25 |
| 19/12 | Sessões de demonstração da v1.2 duram 30 dias | rc14 |
| 19/12 | Interface sem marcas de terceiros (“Smartphone”, “Relógio inteligente”) | brand-neutral |
| 19/12 | Home conta a história da Cleusa antes da tecnologia; privacidade com o texto literal do PO | rc26 |
| 20/12 | Benchmark no visual novo; /demo e /monitor fora do caminho do usuário, acessíveis por URL | rc27 |
| 20/12 | Correções da auditoria: sem “0 alertas” durante o carregamento, Insights coerente, sem códigos crus | rc28 |
| 20/12 | Selos LIVE/SYNTHETIC/REPLAY continuam na interface, com texto humano ao lado | rc28 |
| 20/12 | A personagem da demonstração passa a ser a Dona Cleusa (Ms. Cleusa em inglês) | rc29 |
| 20/12 | Agentes visíveis: “Como o FallGuard decidiu”, seção de inteligência na home, faixa verificável e página /technology sem citar IA | rc30–rc31 |
| 20/12 | App Android pareia lendo o QR do painel e tem o logo | rc32 |
| 20/12 | Relógio recebe a sessão do celular pelo Data Layer | rc33 |
| 20/12 | Mobilidade pelos apps nativos fica fora; demonstrada só pelo navegador | — |
| 20/12 | Congelamento de código às 14:47, definido pelo PO | — |

## Fora de escopo e limitações

**Fora de escopo nesta versão:** acionamento de emergência, ligação de voz, identidade e escalonamento entre vários cuidadores, classificador treinado (sem dataset aprovado, G0), alegação de prevenção ou de risco de queda, publicação nas lojas de aplicativos.

**Limitações conhecidas:**

- Avisos reais só chegam a números e endereços da equipe; o sandbox do WhatsApp não tem garantia de entrega.
- Mobilidade, tendências e benchmark foram validados com dados sintéticos; a fusão multissensor foi testada pela equipe com aparelhos reais.
- Os apps nativos são builds de depuração; a instalação exige APK (celular) ou depuração sem fio (relógio).
- Os apps nativos não alimentam a análise de mobilidade.
- Firmware da placa usa cerca de 91% da flash; uma correção (partição maior) existe numa branch não integrada.
- Camada de IA e geointeligência estão implementadas e desligadas.

**Validação humana pendente (backlog HV-01 a HV-21):** destaques são HV-07 (relógio), HV-09 (placa com impacto e botões), HV-10 (revisão do inglês), HV-11 (celular nativo, parcialmente feito em 20/12) e HV-12 (mobilidade com pessoas).

## Próximos passos depois do hackathon

1. Registrar no repositório este PRD v1.3, as decisões do PO e as evidências reais de 20/12 (HV-11, relógio).
2. Validar a placa com botões físicos e integrar a correção de flash do firmware.
3. Levar a mobilidade aos apps nativos (celular e relógio) e calibrar as regras com pessoas reais.
4. Definir a camada de IA (provedor, limites, revisão) e decidir se ela aparece para o cuidador.
5. Identidade de cuidadores, escalonamento e categorias de resolução.
6. Canal de WhatsApp de produção com número próprio e conta empresarial.
7. Política definitiva de retenção de dados e revisão de privacidade (LGPD).
