# Manual do usuário — FallGuard

> **Aviso:** o FallGuard é um protótipo experimental. Não é um dispositivo médico, não tem
> validação clínica, não previne quedas e não aciona serviços de emergência. Tudo roda em
> **modo de teste**.

Este manual explica como usar o FallGuard no dia a dia. Ele está disponível também em
inglês em [MANUAL.en.md](MANUAL.en.md).

## Índice

- [O que é o FallGuard](#o-que-e-o-fallguard)
- [Começar](#comecar)
- [Conectar aparelhos](#conectar-aparelhos)
- [Ler o painel](#ler-o-painel)
- [Quando acontece um incidente](#quando-acontece-um-incidente)
- [Pedir ajuda e "Estou bem"](#pedir-ajuda-e-estou-bem)
- [Avisos por e-mail e WhatsApp](#avisos-por-e-mail-e-whatsapp)
- [Privacidade e limitações](#privacidade-e-limitacoes)
- [Problemas comuns](#problemas-comuns)
- [Detalhes para avaliadores](#detalhes-para-avaliadores)

## O que é o FallGuard

O FallGuard é um protótipo experimental que identifica possíveis quedas, avisa quem cuida e
mostra quando o monitoramento deixa de funcionar.

Ele combina sinais de celular, câmera, placa FallGuard Edge e relógio Wear OS e explica cada
decisão no painel.

Tudo roda em modo de teste, com dados de testes da equipe.

**Aviso:** protótipo experimental · sem validação clínica · não previne quedas · não aciona
emergência.

## Começar

1. Abra **/care**. Se não houver sessão, o FallGuard cria uma sessão de teste.
2. A sessão de teste da v1.2 vale **30 dias**.
3. A demonstração leva o nome da **Dona Cleusa** e usa **dados de testes da equipe**.
4. No painel você encontra o **Diário**, os **Insights**, os **Sensores** e as páginas de
   incidente.
5. No canto superior, troque o idioma em **Português (BR)** ou **English** quando precisar.

## Conectar aparelhos

Abra **/care** e clique no chip de **Sensores** no cabeçalho para ver o QR e os links de
pareamento. O mesmo QR serve para o celular pelo navegador e para o app Android. A câmera
ambiente tem um link próprio no mesmo modal.

### Celular pelo navegador

1. Em **/care**, clique em **Sensores**.
2. Aponte a câmera do celular para o QR ou copie o link.
3. Abra o link no navegador do celular.
4. Toque em **Começar** (ou no botão de iniciar da tela de captura) e deixe a tela ligada.

### App Android

1. Instale o APK de debug do FallGuard no aparelho. É um build de depuração e não está em
   loja de aplicativos.
2. Abra o app **FallGuard**.
3. Toque em **Ler QR do painel** e aponte para o QR que está em **/care → Sensores**.
4. Se preferir, use **Colar link do QR** ou preencha os dados manualmente.
5. Confira os dados e toque em **Iniciar coleta**.
6. Para parar, toque em **Parar coleta**.

### Relógio Wear OS

1. Instale o app de debug do relógio por **depuração sem fio** (`adb pair`, `adb connect`,
   `adb install`; os comandos estão em `wear/README.md`).
2. No app do celular, depois de ler o QR, toque em **Enviar ao relógio**.
3. No relógio, a tela mostra **Aguardando o celular** e depois **Pronto**.
4. Toque em **Iniciar** no relógio. Para parar, toque em **Parar**.
5. O relógio recebe a sessão do celular e guarda os dados da sessão só na memória.

### Câmera ambiente

1. Abra **/spike** (ou `/spike.html`) pelo link da câmera ambiente em **Sensores**.
2. Apoie o celular ou o notebook num ponto fixo, voltado para a área de circulação.
3. Toque em **Ligar câmera** e permita o acesso à câmera.
4. A imagem é analisada no próprio aparelho: só os pontos do corpo são desenhados e
   **nenhuma imagem sai do aparelho**.
5. Para parar, toque em **Parar**.

### Placa FallGuard Edge

1. A placa FallGuard Edge (ESP32-C3 + GY-521) é uma prova de conceito de bancada.
2. O **botão de ajuda** envia um pedido de ajuda de teste ao painel.
3. O **botão "estou bem"** envia o check-in de teste do último incidente conhecido.
4. A placa precisa de Wi-Fi, NTP e sessão de teste configurados. Os botões físicos ainda
   dependem de validação em hardware.

## Ler o painel

- **Diário:** mostra alertas e períodos sem cobertura, dia a dia. Use os filtros **Todos**,
  **Quedas e alertas**, **Pedido de ajuda**, **Sem cobertura** e **Mobilidade (experimental)**.
- **Insights:** mostra o que os agentes fizeram na semana, os pontos de atenção, os registros
  e a origem dos dados.
- **Chip de Sensores:** no cabeçalho, cada tipo de aparelho aparece com ícone, nome e ponto.
  - **Ponto verde cheio = ativo.**
  - **Ponto cinza vazado = sem sinal.**
  - **"×2" = dois aparelhos do mesmo tipo.** O tooltip e o modal listam cada aparelho com seu
    estado.
  - Passe o mouse para ver **ativo** ou **sem sinal há X min**. Clique para abrir o modal com o
    QR e a lista de aparelhos.
  - Abaixo de 1440 px aparecem só ícone e ponto; em 390 px, só os pontos.
- **Sem cobertura:** quando nenhum aparelho está ativo, aparece o selo âmbar **Sem cobertura**.
  **Sem cobertura nunca significa "tudo bem".** Ausência de sinal não é segurança.

## Quando acontece um incidente

1. O FallGuard pode pedir confirmação à pessoa (check-in de teste).
2. Se a pessoa responder **Estou bem (teste)**, o incidente é resolvido.
3. Se a pessoa pedir ajuda ou não responder no tempo de teste, um alerta de teste é enviado ao
   painel.
4. No painel, o alerta aparece no Diário e na página do incidente.
5. A cuidadora toca em **Vi o alerta** e depois em **Resolvido**, registrando o motivo.
6. Em **Como o FallGuard decidiu**, a página do incidente mostra os passos — cobertura,
   evidência, fusão, alerta e avisos — com as regras usadas em cada etapa.

**Recebido ≠ visto ≠ resolvido.** Ver o alerta não é o mesmo que resolver o incidente.

## Pedir ajuda e "Estou bem"

- No **/care**, use **Pedir ajuda (teste)** para criar um alerta de teste sem sensores. O mesmo
  pedido está no menu da sessão.
- Na página do incidente ou no alerta ativo, use **Estou bem (teste)** ou **Preciso de ajuda
  (teste)** quando o check-in estiver disponível.
- Na placa FallGuard Edge, o botão de ajuda e o botão "estou bem" fazem o mesmo pedido ou
  check-in de teste.
- Nada disso aciona serviços de emergência reais.

## Avisos por e-mail e WhatsApp

- Quando um incidente abre, o FallGuard pode enviar avisos de teste por e-mail e WhatsApp.
- Os avisos vão **só para endereços e números da equipe**.
- O WhatsApp usa o **sandbox da 360dialog**, que tem limite fixo de **200 mensagens** e pode
  estar esgotado.
- O painel mostra o status de cada envio: **enviado**, **na fila** ou **falhou**. O motivo da
  falha aparece em **Ver detalhes técnicos**.
- Se o limite do sandbox for atingido, o envio aparece como **falhou** com o motivo **limite do
  sandbox atingido**.
- **Enviado** não significa **recebido** nem **reconhecido**.

## Privacidade e limitações

- A câmera ambiente analisa a postura no próprio aparelho. Só pontos do corpo são desenhados
  e nenhuma imagem vai ao servidor.
- A captura pelo navegador e a câmera não enviam vídeo; o navegador envia só características.
- A **mobilidade** (passos, cadência, tendências) é **experimental** e só é alimentada pela
  captura no navegador. Os apps nativos Android e Wear OS **não alimentam a mobilidade**.
- Os selos significam:
  - **LIVE:** funcionou com aparelho ou entrada real.
  - **REPLAY:** reprodução de um arquivo autorizado.
  - **SYNTHETIC:** dado gerado para teste.
- Nenhum selo é validação clínica. O app Android de debug compilado sem
  `-PfgLiveCapture=true` envia evidências rotuladas **SYNTHETIC**.
- O protótipo não tem validação clínica, não previne quedas, não substitui supervisão humana e
  não aciona emergência.
- O relógio Wear OS e a placa FallGuard Edge ainda são experimentais.

## Problemas comuns

- **Câmera preta:** confira se outra aba ou app está usando a câmera; permita o acesso à
  câmera nas configurações do navegador; recarregue a página e toque em **Ligar câmera** de
  novo. Use um navegador atualizado e mantenha a página aberta.
- **Aparelho não aparece em Sensores:** confirme que o aparelho iniciou a coleta e está na
  mesma sessão. O chip só mostra aparelhos que já enviaram sinal. Recarregue o painel ou abra
  **Sensores** para ver o estado; sem sinal, o aparelho pode aparecer com ponto vazado.
- **Sessão expirada:** sessões de teste da v1.2 duram 30 dias. Se a sessão expirar, abra
  **/care** para criar outra e pareie os aparelhos de novo.
- **Aviso não chegou:** veja o status no painel (enviado, na fila ou falhou). O WhatsApp usa o
  sandbox da 360dialog com limite de 200 mensagens e pode estar esgotado; os avisos só vão
  para endereços e números da equipe. Verifique também a caixa de spam.
- **App Android bloqueado pelo Play Protect ou pelo Bloqueador automático:** o APK é de debug
  e está fora da Play Store. Se a instalação for bloqueada, permita a instalação de apps
  desconhecidos para esse arquivo ou desative temporariamente a verificação e instale só o APK
  gerado pela equipe. Não baixe APK de outra fonte.
- **Relógio não recebe a sessão:** no celular, toque em **Enviar ao relógio** com o app aberto;
  confirme que o relógio está pareado e com o app FallGuard instalado.

## Detalhes para avaliadores

- [Tecnologia (/technology)](/technology)
- [Benchmark (/benchmark)](/benchmark)
- [README no GitHub](https://github.com/Ralado51/fallguard/blob/main/README.md)
- [Rastreabilidade (TRACEABILITY) no GitHub](https://github.com/Ralado51/fallguard/blob/main/docs/TRACEABILITY.md)
- [Limitações (LIMITATIONS) no GitHub](https://github.com/Ralado51/fallguard/blob/main/docs/LIMITATIONS.md)

O README explica como rodar o projeto localmente. A TRACEABILITY mostra o status de cada
requisito e os testes. As LIMITATIONS listam o que ainda não foi verificado. A página
**/technology** e o **/benchmark** ficam no próprio site.
