# Auditoria de conformidade — 16/12/2026 (commit `e25264e`)

Pedida pelo PO. Base: PRD v1.1. Matriz viva em `docs/TRACEABILITY.md`.

## Achados das investigações

1. **Sem replay humano autorizado ponta a ponta.** O detector nunca disparou com entrada real. A
   amostra sintética (figura palito) não gera evidência. No E2E de /care, a evidência é enviada
   manualmente pela API, o que não comprova o fluxo (HV-01).
2. **Licenças de datasets:** nenhuma confirmada na fonte (`docs/DATASET_CANDIDATES.md`).
   Bloqueia o M03 e o G0.
3. **Validação semântica ausente no backend.** Sonda com 10 payloads semanticamente inválidos:
   **10 aceitos (201) e 10 incidentes abertos.** Casos: `source` USER/IMU/CAREGIVER com tipo
   visual; features vazias; detector desconhecido; `observed_at` em 2099 e 1990; VALID com
   motivos de falha; orientação contraditória; sequência regressiva.
4. **Persistência em memória** em vez de PostgreSQL (PRD §8).
5. **Polling de 2 s** em vez de SSE (PRD §8.5 `/v1/events/stream`).
6. **Sessões não são limpas:** expiradas são recusadas, mas os dados permanecem. Não existe
   `DELETE /v1/demo/session` (PRD §8.5, §10; RF24).
7. **Testes de privacidade pulados sem fixture:** com a amostra ausente, `2 skipped` sem falha.
   O gerador e o manifesto ficam em `data/` (ignorado pelo Git), então num clone limpo a
   privacidade nunca é verificada. O teste também não inspeciona o corpo das requisições à
   própria origem, nem cobre a webcam.
8. **Rotulagem REPLAY/SYNTHETIC inconsistente:** seletor manual com padrão REPLAY. O
   `privacy.spec` processa a amostra sintética rotulada como REPLAY. O `provenance_ref` é igual
   para qualquer arquivo.
9. **README diverge:** descreve fusão, cobertura, replay inercial e o ciclo
   recebido/reconhecido/resolvido como existentes; conta testes que podem ser pulados; cita
   arquivos ausentes num clone; `web/README.md` ainda é o texto padrão do Vite.

## Dívidas técnicas

- Token de sessão em `localStorage` (exposto a XSS).
- Sem rate limiting e sem papéis de demo.
- Spike monolítico, com `setState` a cada frame.
- 2 avisos do oxlint.
- Aviso de depreciação do `httpx` no TestClient.
- Proxy `/v1` só existe em dev/preview.
- Falta `docs/BUILD_EVIDENCE.md` (Nexus, M10).
- Ruído de WebSocket (Local Network Access) nos E2E.

## Gates

- **G0 não aprovado.** Licença não validada; captura validada só com sintético; sem fonte
  humana autorizada; evidência Nexus não registrada; aprovação no evento não confirmada.
- **G1 não aprovado.** Nenhuma entrada real atravessou a cadeia.

## Interpretação a confirmar com o PO

`received_at` é carimbado só pelo servidor, e o servidor recusa o campo vindo do cliente. O
exemplo de payload do §8.3 o inclui. O registro armazenado tem os dois carimbos. Nada no PRD
foi alterado.
