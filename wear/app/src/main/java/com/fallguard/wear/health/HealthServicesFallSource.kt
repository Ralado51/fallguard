package com.fallguard.wear.health

import android.content.Context
import android.util.Log

/**
 * Integração OPCIONAL com o evento nativo de queda do Health Services (Wear OS).
 *
 * Status honesto: esqueleto não validado em relógio físico (HV-07) e não compilado neste
 * ambiente. O Health Services expõe eventos passivos de queda via PassiveMonitoringClient
 * (PassiveEvent); os símbolos exatos dependem da versão da biblioteca instalada no relógio.
 * Por isso a verificação é feita por reflexão e, se indisponível, o app segue somente com
 * SensorManager. Esta classe NUNCA sintetiza quedas nem se apresenta como detector FallGuard.
 * Todo evento aceito deve ser rotulado "algoritmo do relógio, não do FallGuard" (WatchFallEvent).
 */
class HealthServicesFallSource(@Suppress("UNUSED_PARAMETER") context: Context) : WatchFallEventSource {
    private var started = false

    override fun isAvailable(): Boolean = runCatching {
        Class.forName("androidx.health.services.client.PassiveMonitoringClient")
    }.isSuccess

    override fun start(onWatchFall: (detectedAtMs: Long) -> Unit): Boolean {
        if (!isAvailable()) {
            Log.w(TAG, "Health Services indisponível; seguindo apenas com SensorManager")
            return false
        }
        // Registro do PassiveMonitoringClient/PassiveEvent precisa ser validado contra a versão
        // real do Health Services no Galaxy Watch (HV-07). Não fabricamos eventos enquanto isso.
        Log.w(TAG, "Fonte de evento de queda do Health Services pendente de validação física (HV-07)")
        started = false
        return false
    }

    override fun stop() {
        started = false
    }

    companion object {
        private const val TAG = "FallGuardWearHealth"
    }
}
