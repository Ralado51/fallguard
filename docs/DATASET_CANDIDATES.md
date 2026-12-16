# Datasets candidatos — status de licença e verificação

**Status geral: NÃO VERIFICADO.** Este documento foi escrito no G0 (15/12/2026) a partir
apenas do PRD §9.1. **Nada foi baixado, acessado ou licenciado.** Nenhuma linha abaixo
afirma licença; cada item lista o que precisa ser confirmado **na fonte oficial** antes de
qualquer uso, e o que registrar no manifesto (PRD §9.1).

> Regra: sem licença confirmada na fonte + autorização de uso/redistribuição, o dataset não
> entra no repositório nem na demo pública. Nesses casos: fixtures sintéticas declaradas ou
> capturas próprias autorizadas (ver `data/samples/`).

## Candidatos

| Dataset | Uso pretendido (PRD) | URL/DOI no PRD | O que verificar na fonte | Risco/nota |
|---|---|---|---|---|
| **UP-Fall** | Fusão pareada (pose/vídeo + IMU na mesma aquisição) | https://doi.org/10.3390/s19091988 | Onde os dados estão hospedados e sob qual licença/termos; se vídeo e IMU são distribuídos juntos e sincronizados; permissão de uso em demo pública e de redistribuição; versão; declaração ética/consentimento | Quedas simuladas; é o candidato mais forte para H02/fusão pareada — prioridade de verificação |
| **UR Fall** | Baseline visual | https://www.fenix.ur.edu.pl/~mkepski/ds/uf.html | Termos de uso na página; licença explícita ou ausência dela; redistribuição; tamanho/versão; formato dos vídeos | Pequeno; uso e redistribuição a verificar |
| **FallAllD** | Pulso e outras posições (IMU) | Acesso via IEEE DataPort (buscar na fonte) | Condições de acesso do IEEE DataPort (conta/assinatura?), licença do dataset, redistribuição, frequência/posições, versão | Acesso pode exigir IEEE DataPort; conferir condições antes de contar com ele |
| **UMAFall** | IMU em múltiplas posições | https://figshare.com/articles/dataset/UMA_ADL_FALL_Dataset_zip/4214283 | Campo de licença do registro no Figshare; se permite uso comercial/demo e adaptações; versão do arquivo | Licença do arquivo e adaptações a verificar |
| **SisFall** | Baseline cintura (IMU) | https://doi.org/10.3390/s17010198 | Onde/como obter os dados (pedido direto?); termos e licença; redistribuição | Não equivale ao sinal de pulso — não transferir limiares (PRD §8.1) |
| **KFall** | Pesquisa de início do evento | Buscar na fonte (não há DOI no PRD) | Licença/acesso; uso permitido; versão | Usar apenas para pesquisa de início de evento; **não** para promessa de predição |
| **FARSEEING** | Validação futura em quedas reais | https://doi.org/10.1186/s11556-016-0168-9 | Processo de solicitação de acesso; acordo de uso de dados; se há qualquer permissão de redistribuição | Acesso mediante solicitação; provavelmente restrito — não bloquear o P0 nele |

## Checklist por dataset (preencher só com evidência da fonte)

- [ ] URL/DOI oficial e data de consulta
- [ ] Versão do dataset + hash do arquivo baixado (se permitido baixar)
- [ ] Licença textual (nome + link) e permissões: uso em demo pública? redistribuição? adaptações?
- [ ] Processo de acesso (download direto, cadastro, assinatura, pedido por e-mail/formulário)
- [ ] Modalidades e posições do sensor, frequência, unidades, sincronização entre sensores
- [ ] Participantes (IDs pseudônimos), declaração ética/consentimento
- [ ] Rótulos e protocolo de anotação; quedas simuladas vs. reais
- [ ] Split por participante planejado (PRD §9.2.2)
- [ ] Decisão: usar em pesquisa local / incluir na demo / só citar / descartar

## Decisão de corte (PRD §5)

Se nenhum dataset pareado tiver licença confirmada a tempo: apresentar as modalidades
independentes e uma integração **explicitamente sintética**, sem alegar ganho de fusão
validado. Fixtures sintéticas e vídeos autorais declarados (ex.:
`data/samples/synthetic-walk-fall.mp4`, rotulado SYNTHETIC) cobrem o desenvolvimento.
