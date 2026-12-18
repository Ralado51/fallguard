# Evidências de construção (M10) — ESQUELETO

> **Estado:** esqueleto criado em 16/12/2026. **Nenhum dado foi preenchido ainda.** Todo
> campo marcado `PENDENTE` precisa de evidência verificável fornecida pelo responsável do
> projeto. Não invente métricas, consumo, links ou capturas (CLAUDE.md: evidência e
> honestidade). Provas privadas (tickets, capturas de painel) ficam **fora do Git**.

Requisitos do evento (PRD §14): projeto novo dentro da janela; repositório público; vídeo pelo
HackerSquad com narração humana e entrada real; uso significativo e verificável do Nexus;
screenshot privado redigido com modelos, consumo/gasto quando visível e economia estimada;
contribuição do Nexus descrita. Métricas de tokens/gasto/economia não recebem pontos no
julgamento.

## 1. Identificação

- Projeto: FallGuard Intelligence (protótipo experimental, modo TESTE)
- Repositório público: `https://github.com/Ralado51/fallguard` (PENDENTE: conferir visibilidade
  pública e permissões no momento da submissão)
- Janela de criação do projeto: PENDENTE (data/hora do primeiro commit na janela do evento)
- Track/equipe: PENDENTE
- Prazo oficial: 21/12/2026 04h59 BRT (07h59 UTC); meta interna 20/12 22h BRT (PRD §11)

## 2. Modelos e agentes usados

| Papel | Ferramenta/modelo | Onde aparece no processo | Evidência |
|---|---|---|---|
| Agente de código | Claude Code com Nexus Auto (`nexus model list`: smart router `auto`) | Desenvolvimento incremental, revisão, testes, commits | PENDENTE: registro privado de sessões/commits |
| Modelo escolhido | Nexus Auto (roteador que escolhe o modelo por turno) | Sessões de implementação | PENDENTE: captura do painel Nexus |
| Uso significativo | PENDENTE (descrever quais módulos/etapas usaram o Nexus) | — | PENDENTE |

## 2.1 Traduções para inglês (18/12/2026)

- Data: 18/12/2026.
- Arquivos traduzidos/criados em inglês (com o aviso de que a versão em português é a
  referência e a tradução não foi revisada por falante nativo): bloco em inglês no topo de
  `README.md`, `docs/SUBMISSION_DRAFT.en.md`, `docs/LIMITATIONS.en.md` (resumo fiel),
  `docs/DEMO_SCRIPT.en.md`.
- Feito com Claude Code via Nexus (agente de código), conforme registro do responsável pelo
  projeto; prova privada de uso/consumo continua fora do Git (Q8).

## 3. Como o Nexus foi usado (cronologia)

Preencher apenas com fatos verificáveis (datas, commits, decisões). Modelo de tabela:

| Data | Etapa | O que o Nexus/agente fez | Commits | Resultado verificável |
|---|---|---|---|---|
| PENDENTE | G0 scaffold/ADRs | PENDENTE | `a5fbb22`, `98f5be8`, `9eea7b8`, `24eba5a`, `f80e97d`, `f7a5ed7` (exemplos já no histórico) | PENDENTE: confirmar autoria/uso Nexus |
| PENDENTE | … | PENDENTE | PENDENTE | PENDENTE |

Fonte objetiva disponível hoje: `git log --oneline` do repositório. Não inferir uso do Nexus
a partir de commits sem confirmação do responsável.

**Fatos reprodutíveis:** rode `tools/collect_build_facts.sh` (opcionalmente `--no-e2e`) para
obter commit/contagens/datas do Git, versões de ferramentas/dependências e a contagem de
testes que passaram **executando a suíte** neste ambiente. O script não coleta nem inventa
uso do Nexus, desempenho ou validação humana; salve a saída fora do Git ou em `data/`.

## 4. Contribuição do Nexus descrita (para o texto de submissão)

- Problema resolvido com o Nexus: PENDENTE
- O que foi acelerado ou melhorado: PENDENTE
- Frase do recurso favorito ("My favorite feature about Fireworks Nexus is…") e exemplo da
  construção: PENDENTE (falada pela pessoa no vídeo; narração por IA é proibida)

## 5. Screenshot privado redigido (fora do Git)

Guardar fora do repositório (ex.: pasta privada local) e referenciar aqui só o que for seguro:

- Modelo(s) mostrado(s) no painel: PENDENTE
- Consumo/gasto visível: PENDENTE
- Economia estimada: PENDENTE
- Redação de dados sensíveis (tokens, e-mails, IDs de conta): PENDENTE
- Localização do arquivo privado: PENDENTE (não versionar)

## 6. Vídeo de submissão (PRD §14, regras oficiais)

- [ ] Narração humana (sem voz gerada por IA) — PENDENTE
- [ ] Seção 1 — O problema — PENDENTE
- [ ] Seção 2 — Passo a passo e uso do Nexus/agente/modelo — PENDENTE
- [ ] Seção 3 — Demo funcionando com **entrada real** — PENDENTE (ver HV-01/HV-08; ponto em
      aberto no PRD §14: confirmar se replay autorizado conta como entrada real)
- [ ] Seção 4 — Recurso favorito do Nexus com exemplo da construção — PENDENTE
- [ ] Duração e formato conferidos na Submission guide — PENDENTE
- [ ] Limite material e ausência de validação clínica mencionados — PENDENTE
- [ ] Link do vídeo no HackerSquad — PENDENTE

## 7. Checklist de integridade

- [ ] Nenhum segredo, token, dado pessoal, dataset ou vídeo de terceiros no repositório
- [ ] Licenças e contribuições anteriores declaradas (ver `docs/DATASET_CANDIDATES.md`)
- [ ] Evidências de uso Nexus conferidas por uma pessoa
- [ ] TAG/commit final e recibo de submissão registrados
- [ ] Nenhuma métrica fabricada; resultados negativos e limitações declarados
      (`docs/LIMITATIONS.md`)

## 8. Pendências conhecidas hoje

- Uso do Nexus ainda não registrado com prova privada (G0 não aprovado em `TRACEABILITY.md`).
- Vídeo com entrada real e narração humana pendente (HV-08; HV-01 pendente).
- Confirmar elegibilidade/regras finais nas páginas oficiais do evento antes da submissão.
