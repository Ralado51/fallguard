package com.fallguard.mobile.net

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import javax.net.ssl.HttpsURLConnection

data class HttpResult(val code: Int, val serverDateEpochMs: Long? = null) {
    val isSuccess: Boolean get() = code in 200..299
}

/**
 * Cliente HTTPS mínimo. Recusa qualquer URL que não seja https:// (sem cleartext) e não
 * segue redirecionamentos (evita downgrade/redirecionamento para outro host).
 */
class HttpSender(
    baseUrl: String,
    private val bearerToken: String,
    private val timeoutMs: Int = 5_000,
) {
    private val base: String = baseUrl.trimEnd('/')

    init {
        require(base.startsWith("https://")) { "BASE_URL deve usar https:// (cleartext proibido)" }
        require(bearerToken.isNotBlank()) { "token de sessão obrigatório" }
    }

    @Throws(IOException::class)
    fun post(path: String, jsonBody: String): HttpResult {
        require(path.startsWith("/")) { "path inválido" }
        val conn = URL(base + path).openConnection() as? HttpsURLConnection
            ?: throw IOException("conexão não-HTTPS recusada")
        try {
            conn.requestMethod = "POST"
            conn.connectTimeout = timeoutMs
            conn.readTimeout = timeoutMs
            conn.instanceFollowRedirects = false
            conn.useCaches = false
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            conn.setRequestProperty("Accept", "application/json")
            conn.setRequestProperty("Authorization", "Bearer $bearerToken")
            conn.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            stream?.use { it.readBytes() }
            return HttpResult(code, parseDateHeader(conn.getHeaderField("Date")))
        } finally {
            conn.disconnect()
        }
    }

    companion object {
        fun parseDateHeader(value: String?): Long? {
            if (value.isNullOrBlank()) return null
            return try {
                val fmt = SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss zzz", Locale.US)
                fmt.timeZone = TimeZone.getTimeZone("GMT")
                fmt.parse(value)?.time
            } catch (e: Exception) {
                null
            }
        }
    }
}
