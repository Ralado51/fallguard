# Avisos ao cuidador fora da tela (v1.2 rc16)

Decisão do PO registrada em `docs/PO_DECISION_v1.2.md`: quando um incidente abre (pedido de
ajuda — inclusive o botão da FallGuard Edge —, possível queda, check-in), o cuidador pode ser
avisado fora da tela. **Modo TESTE:** nenhum aviso aciona emergência; o status do aviso é
separado do ciclo do incidente e **“enviado” nunca vira “recebido” nem “reconhecido”**.

## Adaptadores

| Canal | Variável de ativação | Padrão | Observação |
|---|---|---|---|
| `SIMULATED` | — (padrão quando nenhum canal real está completo) | ativo | Nada sai do servidor; status `SENT` com motivo “simulado — nenhum envio real”. |
| `EMAIL_SMTP` | `FG_NOTIFY_EMAIL=1` | desligado | Canal ativo da demo; porta 465 = SSL implícito (`SMTP_SSL`), 587 = STARTTLS (ou `FG_SMTP_TLS=ssl\|starttls`). |
| `WHATSAPP_META` | `FG_NOTIFY_WHATSAPP=1` | desligado | **Em homologação**; Cloud API da Meta (`graph.facebook.com`); erro 130497 tratado como falha. |
| `WHATSAPP_D360_SANDBOX` | `FG_NOTIFY_WHATSAPP_D360=1` | desligado | **Sandbox oficial da 360dialog (teste)**; `FG_D360_RECIPIENTS="numero:chave,..."`. |

Se a flag do canal estiver ligada mas faltar segredo, host, `phone_number_id` ou
destinatários, o canal é ignorado com aviso no log; sem nenhum canal real completo o padrão é
`SIMULATED`. Segredos ficam só no ambiente do servidor (VPS, `chmod 600`), nunca no Git,
logs, front, respostas da API ou `repr`. Destinatários aparecem mascarados
(`c***@exemplo.org`, `****1234`).

## Variáveis (só no projeto v1.2)

Repassadas ao backend **somente** pelo override `deploy/v12/docker-compose.v12.yml`; o
Compose da v1.1 não define nenhuma delas (conferido com `docker compose config`). Modelo sem
valores em `deploy/v12/deploy.env.example`.

```
FG_NOTIFY_EMAIL=0|1
FG_SMTP_HOST=smtp.exemplo.org
FG_SMTP_PORT=465            # 465 = SSL implícito; 587 = STARTTLS
FG_SMTP_USER=conta-remetente@exemplo.org
FG_SMTP_PASSWORD=<segredo>
FG_SMTP_TLS=                # opcional: ssl | starttls (vazio/auto escolhe pela porta)
FG_NOTIFY_EMAIL_FROM=       # opcional: remetente; vazio usa FG_SMTP_USER
FG_NOTIFY_EMAIL_TO=cuidador1@exemplo.org,cuidador2@exemplo.org
FG_NOTIFY_WHATSAPP=0|1
FG_NOTIFY_WHATSAPP_D360=0|1
FG_D360_RECIPIENTS=55DDDNNNNNNNN:<chave-360dialog>,55DDDNNNNNNNN:<outra-chave>
FG_WA_TOKEN=<segredo>
FG_WA_PHONE_NUMBER_ID=<id do número no app da Meta>
FG_NOTIFY_WHATSAPP_TO=+55...
FG_WA_API_VERSION=v21.0
FG_NOTIFY_PUBLIC_BASE_URL=https://fallguard-v12.jjnetwork.com.br
FG_NOTIFY_TZ=America/Sao_Paulo
FG_NOTIFY_TIMEOUT_S=5
```

## E-mail — servidor validado pelo PO (Hostinger) e Gmail

Configuração validada pelo PO no servidor: `smtp.hostinger.com`, porta **465** com **SSL
implícito** (`SMTP_SSL`), usuário do domínio `jjnetwork.com.br`; envio real comprovado pelo PO.
O adaptador escolhe o modo pelo número da porta (465 → SSL implícito; 587 → STARTTLS) ou pelo
valor explícito de `FG_SMTP_TLS=ssl|starttls`. O remetente é `FG_SMTP_USER` (ou
`FG_NOTIFY_EMAIL_FROM`, se definido).

```
FG_NOTIFY_EMAIL=1
FG_SMTP_HOST=smtp.hostinger.com
FG_SMTP_PORT=465
FG_SMTP_USER=<conta@jjnetwork.com.br>
FG_SMTP_PASSWORD=<segredo fora do Git>
FG_NOTIFY_EMAIL_TO=<destinatários>
FG_NOTIFY_PUBLIC_BASE_URL=https://<host público do v1.2>
```

## E-mail (Gmail) — passo a passo

1. Use uma conta Google dedicada ao teste (não a conta pessoal do cuidador).
2. Ative a verificação em duas etapas na conta: https://myaccount.google.com/security
3. Crie uma **senha de app**: https://myaccount.google.com/apppasswords (nome sugerido:
   “FallGuard v1.2”). Copie os 16 caracteres sem espaços.
4. No servidor, em `/etc/fallguard-v12/deploy.env` (`chmod 600`):
   - `FG_NOTIFY_EMAIL=1`
   - `FG_SMTP_HOST=smtp.gmail.com`, `FG_SMTP_PORT=587`
   - `FG_SMTP_USER=<conta dedicada>`, `FG_SMTP_PASSWORD=<senha de app>`
   - `FG_NOTIFY_EMAIL_TO=<destinatários separados por vírgula>`
   - `FG_NOTIFY_PUBLIC_BASE_URL=https://<host público do v1.2>`
5. Recrie o backend v1.2 (`docker compose ... up -d backend`). Nunca cole a senha em issue,
   chat, commit ou print.
6. Abra um incidente de teste (pedido de ajuda no painel) e confira no Diário / página do
   incidente o status do aviso (na fila → enviado/falhou + motivo).

Horário no assunto e no corpo (qualquer canal): usa `FG_NOTIFY_TZ` (padrão
`America/Sao_Paulo`), nunca UTC por acidente — ex.: incidente às 15:38Z aparece `12:38`
(valor inválido cai no padrão com aviso no log). Assunto: `FallGuard (TESTE): <tipo> às <hh:mm>`.
Corpo em PT com sensores em nome humano,
link para `/incidents/{id}` (sem token de sessão nem query), “Protótipo, não aciona emergência.”
e sem localização nem dados pessoais. Se o link for aberto num navegador sem a sessão (ex.:
celular a partir do e-mail), `/incidents/{id}` mostra uma tela humana pedindo para abrir no
aparelho do cuidador ou entrar na sessão de demonstração — nunca erro nem página vazia. Envio assíncrono (thread própria, timeout curto de 5 s por
padrão) — a criação do incidente não espera o envio.

## WhatsApp (Meta) — homologação

- `POST https://graph.facebook.com/{FG_WA_API_VERSION}/{FG_WA_PHONE_NUMBER_ID}/messages`,
  `messaging_product=whatsapp`, `type=text`.
- Evidência do PO: a API aceitou o envio, mas o status ficou `failed` com o erro **130497**
  (“Business account is restricted from messaging users in this country”) para destinatário
  no Brasil usando número de teste da Meta. O FallGuard trata 130497 como `FAILED` com motivo
  humano e não marca como enviado.
- **Entrega ao Brasil exige número próprio e conta empresarial verificada na Meta** (ver
  `docs/LIMITATIONS.md`). Enquanto isso, o canal fica desligado por padrão e rotulado “em
  homologação” na interface.

## Idempotência e status

- Um aviso por incidente por canal por destinatário (`UNIQUE (incident_id, channel,
  recipient_hash)`); reenvio de evidência (duplicata 200) não duplica o aviso.
- Status persistido em `notification_deliveries` (migração `0006`): `QUEUED` (na fila),
  `SENT` (enviado) ou `FAILED` (falhou + motivo humano), com `attempts` e `updated_at`.
- `GET /v1/incidents/{id}/notifications` devolve só canal, adaptador, `homologation`,
  destinatário mascarado, status, motivo e tentativas. É escopado à sessão (404 para outra
  sessão).
- O componente `web/src/ui/NotificationStatus.tsx` é inserido com uma linha no alerta ativo
  do Diário e no topo da página do incidente.

## Testes

`backend/tests/test_notify_v12.py` usa adaptadores falsos (SMTP e HTTP mockados) — nenhum
envio real: sucesso, falha SMTP, 130497, não duplicação, segredo ausente → `SIMULATED`,
mascaramento, segredo fora de API/`repr`, v1.1 inalterada.


## WhatsApp — sandbox oficial da 360dialog (rc25)

- Ativação: `FG_NOTIFY_WHATSAPP_D360=1` e `FG_D360_RECIPIENTS="numero:chave,numero:chave"`.
  Cada chave só envia para o próprio número (pares número↔chave); chaves são segredo e nunca
  aparecem em repositório, logs, front, respostas da API ou `repr`; números só mascarados.
- Requisição: `POST https://waba-sandbox.360dialog.io/v1/messages`, header `D360-API-KEY`
  (a chave do destinatário), corpo
  `{"messaging_product":"whatsapp","recipient_type":"individual","to":"55DDDNNNNNNNN","type":"text","text":{"body":"..."}}`.
- Texto: mesmo do e-mail — `FallGuard (TESTE): <tipo> às <hh:mm>` (FG_NOTIFY_TZ), `Sensores:
  <fontes>`, `Painel: <link /incidents/{id} sem token>`, `Protótipo, não aciona emergência.`
- Envio assíncrono com timeout curto; idempotente por incidente/canal/destinatário; status
  próprio (`QUEUED`/`SENT`/`FAILED` + motivo humano) e exibição junto do e-mail na UI
  (“Aviso por WhatsApp: enviado”).
- Evidência do PO: envio real comprovado pelo sandbox oficial da 360dialog para o número do
  próprio PO (16:03). **O sandbox é de teste:** só envia para o número que registrou a chave,
  sem garantia de entrega/SLA; produção exige número próprio e conta empresarial. O canal
  `WHATSAPP_META` (Meta) continua desligado por padrão e documentado (erro 130497).
- Limite do sandbox (rc37): resposta HTTP 429 vira `FAILED` com motivo humano “limite do
  sandbox atingido”; qualquer resposta não 2xx vira `FAILED`, nunca `SENT` (teste unitário com
  HTTP mockado; nenhum envio real).
