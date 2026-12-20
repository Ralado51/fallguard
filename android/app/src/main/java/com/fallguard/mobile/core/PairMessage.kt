package com.fallguard.mobile.core

/**
 * Mensagem celular → relógio pelo Wear OS Data Layer (path `/fallguard/pair`).
 * Leva a base HTTPS, a sessão e o token para o relógio parear sem digitação.
 * O token é apenas serializado em memória para envio transitório; nunca é logado,
 * exibido em Toast, gravado em arquivo/preferências ou colocado em extra de Intent.
 */
object PairMessage {
    const val PATH = "/fallguard/pair"
    const val WATCH_BODY_POSITION = "WRIST"

    /** Monta o JSON de pareamento ou devolve null se algum campo for inválido. */
    fun build(
        baseUrl: String,
        sessionId: String,
        subjectRef: String,
        token: String,
        bodyPosition: String = WATCH_BODY_POSITION,
    ): String? {
        val base = Pairing.normalizeBaseUrl(baseUrl) ?: return null
        if (!Pairing.isValidSessionId(sessionId)) return null
        if (!Pairing.isValidSubjectRef(subjectRef)) return null
        if (!Pairing.isValidToken(token)) return null
        if (bodyPosition != WATCH_BODY_POSITION) return null
        return buildString {
            append('{')
            append("\"v\":1,")
            append("\"base_url\":").append(Json.quote(base)).append(',')
            append("\"session_id\":").append(Json.quote(sessionId)).append(',')
            append("\"subject_ref\":").append(Json.quote(subjectRef)).append(',')
            append("\"token\":").append(Json.quote(token)).append(',')
            append("\"body_position\":").append(Json.quote(bodyPosition))
            append('}')
        }
    }
}
