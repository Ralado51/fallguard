# Rascunho de submissão — FallGuard (modo TESTE)

> Rascunho para revisão humana. **Não contém números, métricas de desempenho, depoimentos nem
> resultados inventados.** Preencha os marcadores antes de enviar; não publique nada que não
> tenha sido conferido. A versão final deve refletir apenas o que estiver verificado.

## Nome e frase curta

- Nome: **FallGuard** (nome de trabalho)
- Frase: *Detectores de queda falham em silêncio. O FallGuard mostra ao cuidador quando
  ninguém está sendo observado e fecha o ciclo com uma pessoa.*

## O que é

FallGuard é um **protótipo experimental** de identificação de possíveis quedas e coordenação
de resposta. Ele **não se posiciona como “mais um detector de queda”**: detectores falham em
silêncio (fora do corpo, sem bateria, sem sinal). O FallGuard mostra ao cuidador quando
ninguém está sendo observado e fecha o ciclo com uma pessoa (recebido ≠ reconhecido ≠
resolvido), combinando evidências visuais (pose estimada **localmente no navegador**) e
inerciais (replay de série IMU), com um motor determinístico de fusão tardia e cobertura por
modalidade.

**Não é dispositivo médico**, não previne quedas, não aciona serviços de emergência reais e
não tem validação clínica. Todo funcionamento é em modo de teste, com dados fictícios e
sintéticos. Nenhum dataset ou gravação humana é redistribuído no repositório.

## As 4 camadas

```
1. Pessoa acompanhada        Galaxy [LIVE] · Watch [em teste] · FallGuard Edge [LIVE]
        ↓
2. Fusão multimodal          Visão [LIVE] · movimento [LIVE] · contexto [experimental]
        ↓
3. FallGuard Intelligence    Mobilidade e tendências [sintético · experimental] · Incidentes [LIVE]
        ↓
4. Cuidador                  Informações compreensíveis e evidências rastreáveis [LIVE]
```

Legenda: **LIVE** = funcionou com aparelho real · **em teste / experimental / sintético** = ainda não validado em uso real.
FallGuard Edge = placa ESP32-C3 + GY-521.

## Por que mais um?

- **Mostra quando não está vigiando:** sem sinal não é “está tudo bem”; o painel mostra a lacuna.
- **Usa o que já existe em casa:** celular, câmera só com pontos do corpo e sensor barato.
- **Fecha o ciclo com uma pessoa:** recebido ≠ reconhecido ≠ resolvido.

Contexto do problema (não é prova do FallGuard): entre pessoas com mais de 90 anos que caíram,
80% não conseguiram se levantar em ao menos uma queda e 30% ficaram no chão por 1 h ou mais, e
a adesão a alarmes é baixa (Fleming & Brayne, BMJ 2008;337:a2227,
doi:10.1136/bmj.a2227); na Inglaterra, apenas 6% de 3.091 idosos relataram usar alarme pessoal
(Nyman & Victor, Ageing & Society 2012, doi:10.1017/S0144686X12000803). Esses números descrevem
o problema; o FallGuard **não foi validado clinicamente**.

## Como funciona

1. **Captura local** — em `/spike.html`, um vídeo autorizado ou a webcam é processado pelo
   MediaPipe no próprio navegador; nenhum frame sai do dispositivo. Em `/monitor`, uma série
   IMU é analisada localmente.
2. **Evidências rotuladas** — toda entrada é rotulada pelo manifesto (hash do arquivo) e
   exibida sempre com selo e texto distintos:
   - **LIVE** — webcam/captura ao vivo após permissão explícita;
   - **REPLAY** — arquivo local autorizado; fora do manifesto aparece como fonte não verificada;
   - **SYNTHETIC** — fixtures sintéticas autorais (vídeo e série IMU), nunca apresentadas
     como validação em humanos.
3. **Fusão tardia determinística** — evidências de visão e IMU da mesma sessão/sujeito, com
   qualidade válida e na mesma janela temporal, são associadas num mesmo incidente; um sinal
   divergente mantém a incerteza e não cancela o alerta automaticamente.
4. **Cobertura** — a interface mostra, por modalidade, disponível, degradada, indisponível ou
   desconhecida, e alerta "sem cobertura" quando nenhum sensor observa. Ausência de sinal
   nunca significa "pessoa segura".
5. **Ciclo do incidente e painel do cuidador** — em `/care` e `/incidents/{id}`, o incidente
   aparece em tempo real (SSE): check-in de teste, alerta de teste, recebimento técnico,
   reconhecimento pelo cuidador e resolução com motivo, tudo na timeline append-only.
6. **Privacidade** — o que sai do navegador são apenas evidências resumidas (features
   numéricas, tipo, versão do detector, proveniência e horários), heartbeats e ações de
   sessão; sem vídeo, áudio ou nome de arquivo. A sessão de teste é efêmera (expira em 24 h e
   é apagada com seus dados).

## O que foi construído (para o texto de envio)

- Aplicação web (React/TypeScript/Vite) com rotas `/`, `/demo`, `/monitor`, `/care`,
  `/incidents/{id}`, `/benchmark` e `/spike.html`.
- Backend FastAPI sobre PostgreSQL com validação semântica de evidências, idempotência,
  fusão tardia determinística, cobertura por modalidade, ciclo de vida do incidente, SSE e
  benchmark reprodutível com cenários sintéticos.
- Deploy em Docker Compose atrás de Traefik compartilhado (nginx + HTTPS), com scripts de
  preflight/smoke, rate limiting por IP e orientação de TLS.
- Testes automatizados (backend com PostgreSQL real, unitários web e E2E em Chromium
  headless) — as contagens exatas estão disponíveis via `tools/collect_build_facts.sh`.
- Firmware experimental ESP32-C3 + MPU-6050 **parcialmente exercitado em hardware (Wi-Fi, NTP e heartbeat v2 aceitos; evidência LIVE não exercitada)**.

## Limitações (declarar sempre)

- Protótipo experimental, sem validação clínica e sem validação em pessoas reais (HV-01…HV-08
  pendentes); os testes usam fixtures sintéticas ou câmera fake.
- O detector visual e a fusão foram exercitados só com dados sintéticos; não há dataset
  pareado licenciado nem alegação de ganho de fusão validado.
- O firmware da placa é experimental, **parcialmente exercitado em hardware (Wi-Fi, NTP e
  heartbeat v2 aceitos; evidência LIVE não exercitada)**; não há fonte IMU LIVE real em uso.
- Limitações completas em `docs/LIMITATIONS.md`.

## Mídia e figuras

Diagramas (arquitetura, estados de cobertura, ciclo do incidente) e capturas rotuladas
**SYNTHETIC** de `/demo`, `/care` e `/monitor`: [docs/MEDIA.md](MEDIA.md). O vídeo (narração
humana) e a foto da placa são adicionados pelo PO **fora do Git**; o espaço com texto
alternativo está em `docs/MEDIA.md` e a página continua íntegra se os arquivos faltarem.

## Uso do Nexus e links (preencher)

- [PREENCHER: prova de uso do Nexus — modelo/agente escolhido, como foi usado e exemplo da
  construção; manter prova privada fora do repositório]
- [PREENCHER: link do vídeo — narração humana, sem voz gerada por IA, com entrada real]
- [PREENCHER: link do deploy — URL pública da demo]

## Checklist antes de enviar

- [ ] Conferir regras finais (duração/formato do vídeo, descrição, envio) na Submission guide.
- [ ] Revisar este texto removendo qualquer afirmação não verificada.
- [ ] Confirmar que não há segredos, domínio real, dados pessoais ou uso inventado do Nexus.
- [ ] Confirmar que os marcadores `[PREENCHER: ...]` foram substituídos apenas por fatos.
