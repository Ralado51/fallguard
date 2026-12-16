# Datasets candidatos — verificação de licença na fonte

**Consulta às fontes oficiais: 16/12/2026.** Nada foi baixado. Cada linha registra só o que a
fonte afirma, com o endereço consultado. "Sem licença declarada" **não** significa permissão:
sem licença, não há autorização de uso nem de redistribuição até resposta dos autores.

> Regra (PRD §9.1): sem licença confirmada + autorização de uso/redistribuição, o dataset não
> entra no repositório nem na demo pública. Avaliação local só "quando permitido".

## Resultado por dataset

| Dataset | Fonte consultada | Licença dos DADOS segundo a fonte | Acesso | Sensores relevantes | Situação para o FallGuard |
|---|---|---|---|---|---|
| **FallAllD** | ieee-dataport.org/open-access/fallalld-comprehensive-dataset-human-falls-and-activities-daily-living | **"Creative Commons Attribution"** (link para CC BY 4.0); "Open Access" | "accessible to all logged in users"; "IEEE Membership is not required" (conta IEEE gratuita). A página também exibe o aviso contraditório "This dataset requires an IEEE DataPort Subscription" | Pulso, cintura e pescoço; acelerômetro e giroscópio a 238 Hz (±8 g; ±2000 dps); magnetômetro 80 Hz; barômetro 10 Hz | **Licença permissiva confirmada na fonte.** Melhor candidato ao replay IMU de pulso (M03). Pendente: o PO baixar com conta própria e conferir se o aviso de assinatura procede |
| **UR Fall** | fenix.ur.edu.pl/~mkepski/ds/uf.html | **CC BY-NC-SA 4.0**; "intended for non-commercial academic use"; uso comercial: contatar os autores; citação pedida (Kwolek & Kepski, CMPB 2014) | Download direto | RGB + profundidade (2 Kinect nas quedas); acelerômetro (PS Move 60 Hz, x-IMU 256 Hz), **posição não informada na página** | Licença confirmada, mas **NC + ShareAlike**: decisão do PO se o uso no Buildathon é não comercial. Baseline visual |
| **UP-Fall** | Artigo (mdpi.com/1424-8220/19/9/1988) e site sites.google.com/up.edu.mx/har-up/ | **Nenhuma licença declarada** no artigo nem no site; só "This dataset is publicly available" e pedido de citação | Download pelo site, sem formulário | Vídeo (2 câmeras) **sincronizado** com IMU, inclusive **pulso**; dados consolidados a ~18,4 Hz | Único candidato com vídeo + pulso pareados (fusão validada, H02). **Sem licença: não usar** até autorização escrita dos autores |
| **UMAFall** | API oficial do Figshare (api.figshare.com/v2/articles/4214283), DOI 10.6084/m9.figshare.4214283.v8 | Campo de licença **vazio** (`license: None`); a descrição pede reconhecimento e citação | Figshare (página web devolveu 403 ao acesso automatizado; a API respondeu) | Rastros de 19 voluntários (ADL e quedas emuladas); posições não conferidas nesta consulta | **Sem licença declarada.** Não usar sem autorização |
| **SisFall** | Artigo (mdpi.com/1424-8220/17/1/198); site sistemic.udea.edu.co | Artigo: **nenhuma licença para os dados** (a CC BY é do artigo). O site de download **não respondeu** (timeout em duas tentativas) | Material suplementar / site SISTEMIC | **Cintura** ("fixed to the waist"), 200 Hz | Não verificado. Sinal de cintura ≠ pulso (PRD §8.1) |
| **KFall** | sites.google.com/view/kfalldataset | **Nenhuma licença declarada**; acesso por formulário com verificação de identidade e afiliação; "not allowed to transfer the KFall dataset to any third-parties" | Pedido aprovado pela equipe | Sensor inercial na **lombar** | Restritivo e fora do pulso. Só pesquisa de início do evento; sem promessa de predição |
| **FARSEEING** | DOI 10.1186/s11556-016-0168-9 | **Não verificado**: a página da editora exigiu autenticação por redirecionamento | (a confirmar) | (a confirmar) | Validação futura; não bloqueia o P0 |

## Decisões que dependem do PO

1. **Replay IMU de pulso (M03, P0):** aprovar o **FallAllD** (CC BY 4.0) e baixá-lo com uma conta
   IEEE própria (o engenheiro não cria contas em nome do PO). Conferir na hora do download se o
   aviso de "subscription" procede. Registrar hash e versão no manifesto.
2. **UR Fall (CC BY-NC-SA 4.0):** decidir se o uso no Buildathon é compatível com "non-commercial".
3. **UP-Fall:** decidir se vale contatar os autores pedindo licença escrita. É o único caminho
   para fusão com dados pareados reais. Sem isso, vale a decisão de corte do PRD §5: fusão
   **explicitamente sintética**, sem alegar ganho validado.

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
