// Modelo de configuração do firmware — SOMENTE NOMES de macros, SEM VALORES.
// Copie para firmware/include/secrets.h (fora do Git; ver .gitignore) e preencha na máquina.
// Nunca commite secrets.h, tokens ou credenciais de Wi-Fi.
#pragma once

#define FG_WIFI_SSID ""
#define FG_WIFI_PASS ""
// Host HTTPS da API (sem barra final), ex.: "https://fallguard.exemplo.com.br"
#define FG_API_BASE ""
// Credenciais efêmeras da sessão de teste (papel SUBJECT) criadas por POST /v1/demo/sessions
#define FG_SESSION_ID ""
#define FG_SUBJECT_REF ""
#define FG_SESSION_TOKEN ""
// Âncora de confiança TLS (PEM da CA raiz, ex.: ISRG Root X1). Validação de certificado é obrigatória.
#define FG_ROOT_CA_PEM ""
// Identificação pública desta placa na proveniência (sem dado pessoal)
#define FG_SOURCE_ID "wear-esp32c3-mpu6050"
