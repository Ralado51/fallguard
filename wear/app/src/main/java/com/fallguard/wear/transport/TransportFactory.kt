package com.fallguard.wear.transport

import android.content.Context
import com.fallguard.wear.WearConfig

object TransportFactory {
    fun create(context: Context, config: WearConfig): EventTransport = when (config.transport) {
        "VIA_PHONE" -> PhoneRelayTransport(context)
        else -> HttpsDirectTransport(config.evidenceUrl, config.heartbeatUrl)
    }
}
