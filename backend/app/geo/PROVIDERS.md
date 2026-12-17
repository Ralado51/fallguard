# Proposta de fontes de mapa/elevação — frente 6 (Geointeligência e rotas)

**Status (v1.2, atualizado em 17/12/2026):** o PO autorizou o **Google Maps Platform**
(Elevation API e Routes API para pedestre) em Q11, atrás de `FG_V12_GEO` (padrão
desligada) **e** `FG_GEO_PROVIDER=google` (padrão `synthetic`). A chave fica apenas no
servidor (`GOOGLE_MAPS_API_KEY`), os tetos diário/mensal bloqueiam chamadas, o cache
respeita TTL <= 30 dias e a política de dados está em `docs/GEO_DATA_POLICY.md`. O
provedor padrão continua sendo `synthetic` (sem rede); nenhuma chamada real ao Google foi
feita — a primeira chamada real depende de aprovação explícita do PO (Q11).

**Status anterior (levantamento inicial, antes da autorização do PO): Nenhum provedor está integrado.** O módulo `backend/app/geo/` operava exclusivamente com fixtures `SYNTHETIC` e
não importava cliente HTTP algum. Qualquer provedor externo ou dado real de localização
exige **aprovação explícita do PO (Q11 em `docs/QUESTIONS_FOR_PO.md`)** e consentimento
explícito do usuário com política de retenção separada (LGPD). As licenças e condições
abaixo são um levantamento inicial e **devem ser confirmadas na fonte oficial** antes de
qualquer uso.

## 1. Mapa/rotas e escadas mapeadas

| Fonte | Uso | Licença / atribuição | Custo | Observações |
|---|---|---|---|---|
| OpenStreetMap (dados) via Overpass API / extracts | Geometria de trajetos, `highway=steps` e `step_count` para escadas mapeadas | ODbL 1.0 — atribuição "© OpenStreetMap contributors" obrigatória; dados derivados compartilháveis sob ODbL | Gratuito, sujeito à política de uso da instância (rate limit, User-Agent identificável, sem uso pesado) | Overpass público tem limites de uso; alternativa é hospedar extract/extrato próprio ou usar instância do PO. Confirmar termos atuais em openstreetmap.org/copyright e wiki.openstreetmap.org/wiki/Overpass_API |
| OpenStreetMap (tiles raster) | Exibição de mapa no front-end (se aprovado) | ODbL para dados; política de tiles da Fundação OSM | Uso de tiles oficiais tem política de uso restrita; recomendável provedor de tiles próprio/terceiro | Não é necessário para a comparação de trajetos (só para UI) |

## 2. Elevação (DEM)

| Fonte | Uso | Licença / atribuição | Custo | Observações |
|---|---|---|---|---|
| Copernicus DEM (GLO-30/GLO-90) | Elevação por ponto para calcular ascensão/inclinação | Licença Copernicus DEM (uso livre com atribuição, incluindo comercial em geral; verificar termos vigentes) | Gratuito (download por tiles) | Necessário confirmar a licença exata e termos de redistribuição na fonte oficial (ESA/Copernicus Data Space) antes do uso |
| SRTM (NASA/NGA, 30 m) | Elevação por ponto | Domínio público nos EUA (NASA) — verificar termos | Gratuito | Resolução ~30 m; pode ser insuficiente para escadas/rampas curtas; confirmar disponibilidade e termos na fonte oficial |

## 3. Provedores comerciais

| Fonte | Uso | Licença / termos | Custo | Observações |
|---|---|---|---|---|
| Google Maps Platform (Directions/Routes, Elevation, Maps) | Rotas, elevação, geocodificação | Termos de serviço Google Maps Platform; restrições de armazenamento/cache e atribuição | Pago por uso (chave de API; há cota gratuita mensal sujeita a mudança) | Chave só no servidor, nunca versionada/logada; custo exige autorização do PO (Q11/Q10); confirmar preços atuais |
| Mapbox (Directions, Terrain-RGB/Tiles) | Rotas, elevação, mapas | Termos Mapbox; atribuição obrigatória | Pago por uso (chave de API; cota gratuita limitada sujeita a mudança) | Mesmas restrições de chave/custo; confirmar preços atuais |

## 4. Política de retenção (placeholder — decisão do PO)

- A retenção de geodados é **separada** da retenção de sessão (24 h) e configurável por
  `FG_GEO_RETENTION_HOURS`; o padrão é **desligada (0 h)** — ver
  `GEO_RETENTION_PLACEHOLDER` e `geo_retention_policy()` em `backend/app/geo/config.py`.
- **A política definitiva de retenção de geodados é decisão do PO** (Q3/Q11). Até lá não
  há armazenamento de geodados nem purga implementada; o placeholder apenas documenta o
  requisito de retenção separada e o padrão mais curto/desligado.

## 5. Pré-requisitos antes de integrar qualquer provedor

1. Aprovação explícita do PO em Q11 (fonte escolhida, licença confirmada na fonte oficial,
   custo aceito e política de retenção).
2. Consentimento explícito do usuário (`consent_explicit: true`, versão do texto e data/hora)
   e retenção separada definida (LGPD).
3. Remover a restrição a dados `SYNTHETIC` apenas no código aprovado, mantendo o rótulo de
   proveniência (`LIVE`/`REPLAY`/`SYNTHETIC`) e a comparação pontual (sem rastreamento
   contínuo por padrão).
4. Validação humana de rotas reais (HV-14) antes de qualquer alegação de precisão.
