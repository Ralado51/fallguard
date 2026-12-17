package com.fallguard.wear

import android.content.Context
import java.util.UUID

/**
 * Configuração local do app. Nenhum segredo é armazenado aqui; a URL do endpoint é configurada
 * em tempo de build (BuildConfig) e pode ser sobrescrita nas preferências locais do dispositivo.
 * App desligado por padrão: exige BuildConfig.WEAR_ENABLED=true E o usuário iniciar a coleta.
 */
class WearConfig(context: Context) {
    private val prefs = context.getSharedPreferences("fallguard_wear", Context.MODE_PRIVATE)

    val buildEnabled: Boolean get() = BuildConfig.WEAR_ENABLED
    val enabledByUser: Boolean get() = prefs.getBoolean(KEY_ENABLED, false)
    val active: Boolean get() = buildEnabled && enabledByUser

    var deviceId: String
        get() = prefs.getString(KEY_DEVICE_ID, null) ?: UUID.randomUUID().toString().also {
            prefs.edit().putString(KEY_DEVICE_ID, it).apply()
        }
        set(value) = prefs.edit().putString(KEY_DEVICE_ID, value).apply()

    var sessionId: String
        get() = prefs.getString(KEY_SESSION_ID, "wear-session-demo")!!
        set(value) = prefs.edit().putString(KEY_SESSION_ID, value).apply()

    var subjectRef: String
        get() = prefs.getString(KEY_SUBJECT_REF, "wear-subject-demo")!!
        set(value) = prefs.edit().putString(KEY_SUBJECT_REF, value).apply()

    var evidenceUrl: String
        get() = prefs.getString(KEY_EVIDENCE_URL, BuildConfig.EVIDENCE_URL)!!
        set(value) = prefs.edit().putString(KEY_EVIDENCE_URL, value).apply()

    var heartbeatUrl: String
        get() = prefs.getString(KEY_HEARTBEAT_URL, BuildConfig.HEARTBEAT_URL)!!
        set(value) = prefs.edit().putString(KEY_HEARTBEAT_URL, value).apply()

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
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_SESSION_ID = "session_id"
        private const val KEY_SUBJECT_REF = "subject_ref"
        private const val KEY_EVIDENCE_URL = "evidence_url"
        private const val KEY_HEARTBEAT_URL = "heartbeat_url"
        private const val KEY_TRANSPORT = "transport"
    }
}
