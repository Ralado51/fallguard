package com.fallguard.wear.transport

import java.net.HttpURLConnection
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/**
 * Envio direto por HTTPS com validação de certificado padrão da plataforma
 * (nenhum TrustManager customizado, nenhum pin inseguro). Sem segredos embutidos.
 */
class HttpsDirectTransport(
    private val evidenceUrl: String,
    private val heartbeatUrl: String,
    private val bearerToken: String,
    private val connectTimeoutMs: Int = 10_000,
    private val readTimeoutMs: Int = 10_000,
) : EventTransport {
    override val name: String = "HTTPS_DIRECT"

    override fun send(envelopeJson: String): SendResult = post(evidenceUrl, envelopeJson)

    override fun sendHeartbeat(heartbeatJson: String): SendResult = post(heartbeatUrl, heartbeatJson)

    override fun fetchServerTimeMs(): Long? {
        return runCatching {
            val conn = URL(evidenceUrl).openConnection() as HttpsURLConnection
            conn.requestMethod = "HEAD"
            conn.connectTimeout = connectTimeoutMs
            conn.readTimeout = readTimeoutMs
            conn.useCaches = false
            if (bearerToken.isNotEmpty()) conn.setRequestProperty("Authorization", "Bearer $bearerToken")
            try {
                conn.responseCode
                conn.date.takeIf { it > 0L }
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
    }

    private fun post(url: String, body: String): SendResult {
        var conn: HttpsURLConnection? = null
        return try {
            if (!url.startsWith("https://")) {
                return SendResult.Permanent("url_not_https")
            }
            conn = URL(url).openConnection() as HttpsURLConnection
            conn.requestMethod = "POST"
            conn.connectTimeout = connectTimeoutMs
            conn.readTimeout = readTimeoutMs
            conn.doOutput = true
            conn.useCaches = false
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            conn.setRequestProperty("Accept", "application/json")
            conn.setRequestProperty("User-Agent", "FallGuard-Wear/0.1")
            if (bearerToken.isNotEmpty()) conn.setRequestProperty("Authorization", "Bearer $bearerToken")
            val bytes = body.toByteArray(Charsets.UTF_8)
            conn.setFixedLengthStreamingMode(bytes.size)
            conn.outputStream.use { it.write(bytes) }
            val code = conn.responseCode
            when {
                code in 200..299 -> SendResult.Sent
                code == 408 || code == 429 || code >= 500 -> SendResult.Retryable("http_$code")
                code == 401 || code == 403 || code == 404 -> SendResult.Permanent("http_$code")
                code in 400..499 -> SendResult.Permanent("http_$code")
                else -> SendResult.Retryable("http_$code")
            }
        } catch (e: Exception) {
            SendResult.Retryable(e.javaClass.simpleName + ": " + (e.message ?: ""))
        } finally {
            conn?.disconnect()
        }
    }
}
