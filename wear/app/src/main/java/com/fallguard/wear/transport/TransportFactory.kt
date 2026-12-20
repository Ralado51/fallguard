package com.fallguard.wear.transport

import android.content.Context
import com.fallguard.wear.WearConfig
import com.fallguard.wear.core.WearSession

object TransportFactory {
    /**
     * Monta o transporte com a sessão recebida do celular. HTTPS_DIRECT usa a base HTTPS
     * pareada + token em memória e cai no relay via celular (`PhoneRelayTransport`) quando o
     * envio direto falha de forma retentável (ex.: sem rede). VIA_PHONE usa só o relay.
     */
    fun create(context: Context, config: WearConfig, session: WearSession): EventTransport {
        val base = session.baseUrl.trimEnd('/')
        val direct = HttpsDirectTransport(
            evidenceUrl = "$base/v1/v2/evidence",
            heartbeatUrl = "$base/v1/v2/coverage/heartbeat",
            bearerToken = session.token,
        )
        return when (config.transport) {
            "VIA_PHONE" -> PhoneRelayTransport(context)
            else -> FallbackTransport(direct, PhoneRelayTransport(context))
        }
    }
}
