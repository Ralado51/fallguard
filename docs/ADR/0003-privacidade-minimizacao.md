# ADR-0003 — Privacidade por padrão: minimização, sessões efêmeras, zero imagem no servidor

**Status:** aceito (G0, 15/12/2026) · **Contexto:** PRD §10, M09, RF01/RF24/RF25

## Contexto

O produto lida com vídeo de pessoas e dados derivados vinculáveis à saúde. A demo é pública e deve funcionar sem cadastro, sem coletar dados pessoais (RF01), preservando LGPD para qualquer piloto futuro.

## Decisão

- **Nada de imagem/áudio no servidor**: só evidências derivadas (features, não frames). Áudio nunca é solicitado. Vídeo bruto nunca é gravado.
- **Sessões efêmeras**: credencial gerada pelo servidor no POST /v1/demo/sessions; IDs de sessão fornecidos pelo cliente não são autenticação (RF25); limpeza proposta em até 24 h.
- **Pseudonimização**: `subject_ref` fictício por sessão; sem nome, telefone ou conta; sem identificação por rosto.
- **Segredos fora do Git** (já coberto pelo `.gitignore`: `.env*`, `data/`, `datasets/`, `*.mp4`); provas privadas do Nexus ficam fora do repositório.
- Entradas de demonstração: apenas vídeos autorais/sintéticos declarados ou datasets com licença confirmada na fonte — nada é redistribuído sem permissão.

## Consequências

- ✅ Isolamento e minimização verificáveis por testes de acesso e inspeção de rede.
- ✅ Superfície de dados pessoais mínima; base legal só se tornará necessária em piloto com pessoas reais.
- ⚠️ Sem vídeo bruto não há reprocessamento posterior — aceito: evidências derivadas bastam para o protótipo.
- ⚠️ Dados derivados ainda podem ser pessoais quando vinculados à saúde; qualquer uso além da demo exige avaliação LGPD/ética (PRD §10).
