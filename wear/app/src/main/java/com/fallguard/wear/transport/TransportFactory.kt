package com.fallguard.wear.transport

import android.content.Context
import com.fallguard.wear.WearConfig

/**
 * Transporte do relógio. O transporte VIA_PHONE (Data Layer) está DESLIGADO nesta versão:
 * o receptor correspondente no app Android não foi implementado, então o caminho não é
 * funcional. Qualquer configuração VIA_PHONE cai em HTTPS_DIRECT (único transporte ativo).
 */
object TransportFactory {
    fun effectiveTransport(requested: String): String = "HTTPS_DIRECT"

    fun create(context: Context, config: WearConfig): EventTransport =
        HttpsDirectTransport(config.evidenceUrl, config.heartbeatUrl)
}
