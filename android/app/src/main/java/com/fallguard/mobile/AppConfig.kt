package com.fallguard.mobile

/**
 * Configuração de build/runtime. Nenhum segredo é embutido: BASE_URL vem de -PfgBaseUrl e o
 * token de sessão é digitado em runtime e mantido apenas em memória durante o serviço.
 */
object AppConfig {
    const val BASE_URL: String = BuildConfig.BASE_URL
    const val LIVE_CAPTURE: Boolean = BuildConfig.LIVE_CAPTURE

    // Rotas do gateway v1.2 (backend/app/gateway_v2.py).
    const val EVIDENCE_PATH = "/v1/v2/evidence"
    const val HEARTBEAT_PATH = "/v1/v2/coverage/heartbeat"

    const val HEARTBEAT_INTERVAL_MS = 2_000L
    const val WINDOW_MS = 5_000L
    const val WORKER_TICK_MS = 200L
    const val HTTP_TIMEOUT_MS = 5_000

    const val DEFAULT_BODY_POSITION = "POCKET"
    const val SOURCE_ID = "fallguard-android-imu"
    const val SYNTHETIC_PROVENANCE_REF = "android-build-synthetic"
    const val LIVE_PROVENANCE_REF = "android-phone-live"
}
