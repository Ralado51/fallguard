package com.fallguard.wear

import android.content.Context

/**
 * Configuração local do app (flags/transporte). A sessão pareada (base URL, session_id,
 * subject_ref, token, body_position, device_id) NÃO fica aqui: vive só em memória
 * (`core/WearSessionMemory.kt`). Nenhum token é persistido em SharedPreferences.
 * App desligado por padrão fora do build debug: exige BuildConfig.WEAR_ENABLED e o usuário
 * tocar "Iniciar" após receber a sessão do celular.
 */
class WearConfig(context: Context) {
    private val prefs = context.getSharedPreferences("fallguard_wear", Context.MODE_PRIVATE)

    val buildEnabled: Boolean get() = BuildConfig.WEAR_ENABLED
    val enabledByUser: Boolean get() = prefs.getBoolean(KEY_ENABLED, false)
    val active: Boolean get() = buildEnabled && enabledByUser

    /** HTTPS_DIRECT (padrão) ou VIA_PHONE. */
    var transport: String
        get() = prefs.getString(KEY_TRANSPORT, BuildConfig.TRANSPORT)!!
        set(value) = prefs.edit().putString(KEY_TRANSPORT, value).apply()

    var enabled: Boolean
        get() = enabledByUser
        set(value) = prefs.edit().putBoolean(KEY_ENABLED, value).apply()

    val samplingHz: Int get() = BuildConfig.SAMPLING_HZ
    val queueMaxSize: Int get() = BuildConfig.QUEUE_MAX_SIZE
    val heartbeatIntervalMs: Long get() = BuildConfig.HEARTBEAT_INTERVAL_MS
    val healthServicesFallEnabled: Boolean get() = BuildConfig.HEALTH_SERVICES_FALL_ENABLED

    companion object {
        private const val KEY_ENABLED = "enabled"
        private const val KEY_TRANSPORT = "transport"
    }
}
