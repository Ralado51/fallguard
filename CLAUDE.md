# Regras de trabalho — FallGuard

## Governança do produto (Product Owner)

O engenheiro implementa subordinado às decisões do Product Owner (PO).

- `docs/PRD.md` é a **fonte oficial de verdade**. Não o edite para adequá-lo à implementação.
  Mudanças no PRD só com autorização explícita do PO.
- Para o trabalho novo da v1.2 (RF31–RF38 e frentes da decisão v1.2), `docs/PRD_v1.2.md` e
  `docs/PO_DECISION_v1.2.md` são a fonte oficial; `docs/PRD.md` v1.1 permanece como baseline
  histórico e continua valendo para tudo que não seja v1.2.
- Não altere decisões de produto, arquitetura, prioridade, tecnologia, requisito funcional ou
  critério de aceite sem autorização explícita. Não transforme P0 em P1. Não simplifique
  requisito para declarar tarefa concluída.
- Conflito com o PRD ou impossibilidade técnica: apresente alternativas e impactos e **aguarde
  aprovação**. Peça aprovação somente quando for preciso alterar uma decisão já estabelecida.
- A ausência temporária de testes humanos não interrompe tarefas independentes: siga com os
  módulos P0 que não dependem deles, no cronograma do PRD §11.

## Evidência e honestidade

- Mocks, dados sintéticos e chamadas manuais à API **nunca** comprovam um fluxo real. Use
  fixtures sintéticas só em testes unitários e de integração, e mocks só para contratos e
  comportamentos isolados.
- Rotule sempre a entrada como `LIVE`, `REPLAY` ou `SYNTHETIC`, e identifique explicitamente
  protótipos, mocks, replays e limitações (`docs/LIMITATIONS.md`).
- Não fabrique resultados, métricas ou evidências. Não apresente teste sintético como validação
  em humanos.
- Teste nunca pode ser pulado em silêncio: fixture ou dependência ausente é **falha**, não skip.
- Status de requisito, na escala:
  1 Não iniciado · 2 Em desenvolvimento · 3 Implementado · 4 Validado tecnicamente ·
  5 Aguardando validação humana · 6 Aceito pelo PO.
  Só o PO concede o 6. Não declare requisito concluído com critério de aceite pendente.
- Mantenha `docs/TRACEABILITY.md` (RF → arquivos → testes → status) atualizado em toda mudança
  que afete um requisito, e registre pendências de validação humana em
  `docs/HUMAN_VALIDATION_BACKLOG.md`.

## Git

- Ao concluir cada passo pequeno e verificado, faça um commit com mensagem clara no formato
  `tipo: descrição` (`feat`, `fix`, `docs`, `test`, `chore`).
- Antes de cada commit, rode `git status` e `git diff --stat` e adicione **apenas** os
  arquivos do passo (nunca `git add -A` às cegas).
- Nunca commite `.env`, chaves, tokens, datasets, vídeos ou dados pessoais. O repositório é
  público. O `.gitignore` não deve ser enfraquecido.
- Depois de cada commit, rode `git push`.
- Se um teste falhar, não commite como concluído; diga o que falhou.
- Durante uma auditoria pedida pelo PO, não altere arquivos nem faça commits.
- No fim de cada resposta, liste os commits feitos e o que ficou sem verificar.
