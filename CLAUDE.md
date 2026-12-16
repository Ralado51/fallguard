# Regras de trabalho — FallGuard

Seguir sempre, em todas as tarefas:

- Ao concluir cada passo pequeno e verificado, faça um commit com mensagem clara no formato
  `tipo: descrição` (`feat`, `fix`, `docs`, `test`, `chore`).
- Antes de cada commit, rode `git status` e `git diff --stat` e adicione **apenas** os
  arquivos do passo (nunca `git add -A` às cegas).
- Nunca commite `.env`, chaves, tokens, datasets, vídeos ou dados pessoais. O repositório é
  público. O `.gitignore` não deve ser enfraquecido.
- Depois de cada commit, rode `git push`.
- Se um teste falhar, não commite como concluído; diga o que falhou.
- No fim de cada resposta, liste os commits feitos e o que ficou sem verificar.
