# ADR-0002 — Fusão tardia (late fusion) determinística, só com associação confirmada

**Status:** aceito (G0, 15/12/2026) · **Contexto:** PRD §8.1, M04, RF08–RF10

## Contexto

Temos dois detectores independentes (visual e inercial). A fusão poderia ser precoce (nível de sinal bruto) ou tardia (nível de eventos), e poderia tratar modalidade ausente como "sem risco".

## Decisão

- **Late fusion** no nível de eventos candidatos: cada detector emite evidências versionadas; o motor combina evidências apenas quando **mesma sessão + identidade conhecida + janela temporal compatível + qualidade válida** (RF08/RF09).
- Motor **determinístico** (regras versionadas `rules-v1`), pesos e limiares configuráveis e **congelados antes do teste final** (PRD §9.2.3).
- Ausência de sinal é **unknown, nunca zero**; divergência entre sensores mantém a incerteza e não cancela alerta por um único sinal contrário (RF10).
- Sem dados pareados licenciados, a fusão é apresentada como **integração explicitamente sintética**, sem alegar ganho validado (PRD §5, decisão de corte).

## Consequências

- ✅ Simples de auditar: cada alerta cita quais regras e evidências o produziram (RF23).
- ✅ Ablation test IMU-only vs vision-only vs fusão é direto (H02).
- ⚠️ Não corrige erros de sincronização: associação temporal incerta ⇒ não fundir e registrar o motivo.
- ⚠️ Menor teto de desempenho que fusão precoce — aceitável para um protótipo experimental que privilegia explicabilidade.
