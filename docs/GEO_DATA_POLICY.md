# Política de dados — Geointeligência com Google Maps Platform (FallGuard v1.2)

**Data:** 17/12/2026
**Escopo:** frente 6 (Geointeligência e rotas), provedor Google Maps Platform autorizado
pelo PO em Q11 (`docs/QUESTIONS_FOR_PO.md`).
**Status:** implementado atrás de flags desligadas por padrão. **Nenhuma chamada real ao
Google foi feita.** A primeira chamada real exige aprovação explícita do PO (Q11) e chave
própria configurada fora do repositório.

## 1. Flags e ativação

O provedor Google só pode ser usado quando **ambas** as condições valem:

- `FG_V12_GEO` habilitada (`1`/`true`/`yes`/`on`); padrão **desligada**.
- `FG_GEO_PROVIDER=google`; padrão `synthetic`.

Qualquer outra combinação mantém o comportamento padrão `synthetic` (fixtures SINTÉTICAS,
sem rede), inalterado. Sem a chave `GOOGLE_MAPS_API_KEY` no ambiente do servidor, as
funções falham com erro estruturado (`GEO_PROVIDER_CONFIG_ERROR`) **antes** de qualquer
requisição HTTP.

## 2. Dados enviados ao Google

Somente o mínimo necessário para a consulta pontual (`mode="one_shot"`):

- **Routes API (`computeRoutes`, `travelMode=WALK`):** coordenadas de origem e destino
  (latitude/longitude, arredondadas a 6 casas decimais). O field mask solicitado é
  `routes.distanceMeters,routes.duration` — **sem polyline** e sem instruções de navegação.
- **Elevation API:** coordenadas dos pontos de amostra ao longo do trajeto (lote de no
  máximo **512 localizações por requisição**, limite documentado da API; trajetos maiores
  são divididos em vários lotes, cada um contando na cota).

## 3. Dados que NÃO são enviados ao Google

- Nome, e-mail, token de sessão, identificadores de usuário ou de dispositivo.
- Vídeo, áudio, imagens ou dados de saúde/sensores.
- Trilhas brutas contínuas ou histórico de localização.
- Chave de API em URL pública, log, exceção, `repr` ou resposta.

## 4. Consentimento explícito e versionado

- Toda chamada exige consentimento explícito (`consent_explicit=true`), com
  `consent_text_version` não vazia e `consent_at` em ISO-8601 (validação em
  `backend/app/geo/config.py:validate_consent`). Sem consentimento válido, a chamada é
  recusada com `GEO_CONSENT_REQUIRED` antes de qualquer rede.
- O consentimento normalizado (versão e data/hora UTC) é devolvido no resultado.
- Somente comparação pontual (`one_shot`) é aceita; modo contínuo/rastreamento é recusado
  com `GEO_CONTINUOUS_MODE_REFUSED`.

## 5. Retenção, cache e TTL

- **Nada de trilha bruta é armazenado.** Os resultados públicos contêm apenas agregados:
  distância, duração (rotas), ascensão/descida, inclinação média/máxima, contagem de
  amostras e escadas como desconhecido. Não há persistência de pontos de rota nem de
  elevações por ponto.
- Cache em memória (não persistido em disco, por processo), com relógio injetável e TTL
  configurável por `FG_GEO_CACHE_TTL_S`. **Qualquer TTL acima de 30 dias corridos
  (`2.592.000 s`) é rejeitado** (`provider_cache_ttl_exceeded`); TTL 0 desabilita o cache.
- **Elevação:** o cache fica desabilitado por padrão (TTL 0), conforme a regra abaixo.
- Retenção de geodados permanece separada da retenção de sessão e desligada por padrão
  (`FG_GEO_RETENTION_HOURS`, placeholder; política definitiva é decisão do PO — Q3/Q11).

### 5.1 Regras oficiais de cache do Google (consultadas em 17/12/2026)

Fontes oficiais lidas:

1. **Google Maps Platform Terms of Service** —
   <https://cloud.google.com/maps-platform/terms>
   - §3.2.3(b) *No Caching*: "Customer will not cache Google Maps Content except as
     expressly permitted under the Maps Service Specific Terms."
   - §3.2.3(a) *No Scraping* proíbe, entre outros, "bulk download of ... elevation values".
   - §4.4(c)(iii)(B): não obter/cachear localização do usuário final sem consentimento
     expresso, prévio e revogável.
2. **Google Maps Platform Service Specific Terms** —
   <https://cloud.google.com/maps-platform/terms/maps-service-terms>
   - **Directions API §4.3** e **Routes API §20.3**: "Customer may temporarily cache
     latitude (lat) and longitude (lng) values from the Routes API for up to 30
     consecutive calendar days, after which Customer must delete the cached latitude and
     longitude values."
   - **Elevation API:** **não há provisão específica de cache** nos Maps Service Specific
     Terms (o documento não menciona Elevation API). Portanto não há permissão expressa
     para cachear conteúdo da Elevation API.
3. **Elevation API Policies** —
   <https://developers.google.com/maps/documentation/elevation/policies>
   - "Cache or store Google Maps Content only as expressly permitted under the Google Maps
     Platform Service Specific Terms."
   - Proíbe exportar/extrair/raspar conteúdo, incluindo "bulk download ... elevation
     values".
4. **Elevation API — Requests** —
   <https://developers.google.com/maps/documentation/elevation/requests-elevation>
   - Limite de **512 pontos** por requisição (`locations`/`path`): "There is a 512 point
     limit for this specific parameter."
5. **Elevation API — Usage and Billing** —
   <https://developers.google.com/maps/documentation/elevation/usage-and-billing>
   - Confirma 512 localizações por requisição.

**Decisão implementada:** teto absoluto de 30 dias corridos para qualquer cache de
conteúdo do Google; padrão de 24 h para rotas; **elevação com cache desabilitado por
padrão (TTL 0)** por ausência de permissão expressa de cache nos termos. Habilitar cache de
elevação em produção exige aprovação do PO/jurídico. Cache é apenas em memória e nunca
persistido.

## 6. Escadas

Nem a Routes API (`RouteLegStep`: `distanceMeters`, `staticDuration`, `polyline`,
`startLocation`, `endLocation`, `navigationInstruction`, `travelAdvisory`,
`localizedValues`, `transitDetails`, `travelMode`) nem a Directions API (`step`:
`duration`, `end_location`, `html_instructions`, `polyline`, `start_location`,
`travel_mode`, `distance`, `maneuver`, `transit_details`) expõem dados de escadas para
rotas de pedestre. Fontes consultadas em 17/12/2026:

- <https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes>
- <https://developers.google.com/maps/documentation/routes/understand-route-response>
- <https://developers.google.com/maps/documentation/directions/responses>

O resultado marca `stairs = "desconhecido (fonte)"` e `stairs_source = "unknown"`. Nenhum
dado de escadas é inferido ou inventado.

## 7. Controle de custo e resiliência

- **Teto diário** `FG_GEO_DAILY_CALL_LIMIT` (padrão 50) e **teto mensal**
  `FG_GEO_MONTHLY_CALL_LIMIT` (padrão 500), contados em UTC por processo (em memória; não
  compartilhado entre workers e zerado ao reiniciar — limitação conhecida). Ao atingir o
  teto, a chamada é bloqueada com erro estruturado `provider_call_limit_reached` **sem
  enviar requisição HTTP**. Cada tentativa de retry também consome cota. Limite 0 bloqueia
  todas as chamadas.
- **Timeout** `FG_GEO_HTTP_TIMEOUT_S` (padrão 5 s).
- **Retry/backoff** apenas em erros transitórios (HTTP 429/5xx, timeout, falha de rede),
  com no máximo 2 retentativas (3 tentativas no total) e backoff exponencial (0,5 s e 1 s).
  Erros 4xx não transitórios não são repetidos.
- Contador e cache são **por processo**; em deploy multi-worker o teto efetivo pode ser
  multiplicado pelo número de processos. Para produção, recomenda-se teto conservador ou
  contador compartilhado (pendente de decisão do PO).

## 8. Manuseio da chave

- A chave vem exclusivamente da variável de ambiente do servidor `GOOGLE_MAPS_API_KEY`.
  Seu nome aparece apenas em `.env.example` (sem valor); `.env` continua ignorado pelo
  `.gitignore`.
- A chave nunca é escrita em log, mensagem de exceção, `repr` de requisição ou resultado.
  `HttpRequest.__repr__` redige `key` e `X-Goog-Api-Key`. Erros HTTP/timeout são
  convertidos em mensagens estáticas sem URL.
- Nenhuma chave real foi usada ou commitada nesta frente.

## 9. Aprovação antes da primeira chamada real (Q11)

- Os testes usam transporte HTTP simulado (`MOCK`), sem rede; nenhuma chamada real ao
  Google é feita na suíte.
- **Antes da primeira chamada real:** o PO deve aprovar explicitamente (Q11) a ativação em
  produção, a chave e o orçamento/cotas, a política de retenção definitiva e a exceção de
  cache de elevação (se desejada). Também é necessária validação humana de rotas reais
  (HV-14) antes de qualquer alegação de precisão.

## 10. Limitações registradas

- Provedor Google não foi exercitado contra a API real (sem chave e sem aprovação do PO);
  contratos foram validados apenas com respostas simuladas `MOCK` baseadas na documentação.
- Contador de cota e cache são em memória e por processo.
- Inclinação é derivada de amostras de elevação do DEM do Google (resolução não validada em
  campo), não de medição no terreno.
- Escadas: desconhecido (fonte).
- Retenção separada de geodados segue como placeholder até decisão do PO.
