package com.fallguard.mobile.core

import java.net.URI
import java.security.SecureRandom
import java.util.Base64

/** Dados de pareamento celular ↔ painel (mesmo contrato de `web/src/ui/pairing.ts`). */
data class PairingPayload(
    val sessionId: String,
    val subjectRef: String,
    val token: String,
    val deviceId: String,
    val bodyPosition: String,
)

/** Link lido do QR: base HTTPS derivada do próprio QR + payload validado + rota do painel. */
data class PairingLink(
    val baseUrl: String,
    val endpoint: String,
    val payload: PairingPayload,
)

/**
 * Parser/validador do QR do painel (`/care` → Sensores → conectar celular).
 *
 * Aceita somente `https://<host>/capture.html#pair=<payload>` e
 * `https://<host>/spike.html#pair=<payload>`. O payload é JSON em base64url com
 * `v=1`, `session_id`, `subject_ref`, `token`, `device_id` e `body_position` (lista fixa),
 * espelhando `decodePairing` de `web/src/ui/pairing.ts`. O token só é devolvido em memória.
 */
object Pairing {
    const val PATH_CAPTURE = "/capture.html"
    const val PATH_SPIKE = "/spike.html"

    val POSITIONS = listOf(
        "POCKET", "HAND", "UNKNOWN", "TRUNK", "CHEST", "WAIST", "WRIST", "FULL_BODY",
    )

    private val ID_RE = Regex("^[A-Za-z0-9._:-]{1,80}$")
    private val TOKEN_RE = Regex("^[A-Za-z0-9._-]{8,200}$")
    private val B64URL_RE = Regex("^[A-Za-z0-9_-]+$")
    private const val DEVICE_ID_PREFIX = "android-app-"

    fun isValidSessionId(value: String): Boolean = ID_RE.matches(value)
    fun isValidSubjectRef(value: String): Boolean = ID_RE.matches(value)
    fun isValidToken(value: String): Boolean = TOKEN_RE.matches(value)
    fun isValidPosition(value: String): Boolean = value in POSITIONS

    /** Normaliza a base HTTPS (esquema + host; porta só se não for 443; sem caminho/query). */
    fun normalizeBaseUrl(raw: String): String? {
        val text = raw.trim()
        if (text.isEmpty()) return null
        val uri = try {
            URI(text)
        } catch (e: Exception) {
            return null
        }
        if (!uri.scheme.equals("https", ignoreCase = true)) return null
        if (uri.rawUserInfo != null || uri.rawQuery != null || uri.rawFragment != null) return null
        val host = uri.host ?: return null
        if (host.isBlank()) return null
        val path = uri.rawPath
        if (!path.isNullOrEmpty() && path != "/") return null
        return buildString {
            append("https://")
            append(host.lowercase())
            val port = uri.port
            if (port != -1 && port != 443) {
                append(':')
                append(port)
            }
        }
    }

    /** `device_id` do app Android: prefixo próprio + 4 dígitos hexadecimais aleatórios. */
    fun generateDeviceId(random: SecureRandom = SecureRandom()): String {
        val hex = StringBuilder(DEVICE_ID_PREFIX)
        repeat(4) { hex.append("0123456789abcdef"[random.nextInt(16)]) }
        return hex.toString()
    }

    /** Decodifica e valida o payload base64url do fragmento `#pair=`. */
    fun decodePayload(encoded: String): PairingPayload? {
        if (!B64URL_RE.matches(encoded)) return null
        val bytes = try {
            val pad = (4 - encoded.length % 4) % 4
            Base64.getUrlDecoder().decode(encoded + "=".repeat(pad))
        } catch (e: IllegalArgumentException) {
            return null
        }
        val raw = String(bytes, Charsets.UTF_8)
        val obj = try {
            JsonValueParser(raw).parseDocument() as? Map<*, *> ?: return null
        } catch (e: IllegalArgumentException) {
            return null
        }
        val v = obj["v"] as? Double ?: return null
        if (v != 1.0) return null
        val sessionId = obj["session_id"] as? String ?: return null
        if (!ID_RE.matches(sessionId)) return null
        val subjectRef = obj["subject_ref"] as? String ?: return null
        if (!ID_RE.matches(subjectRef)) return null
        val token = obj["token"] as? String ?: return null
        if (!TOKEN_RE.matches(token)) return null
        val deviceId = obj["device_id"] as? String ?: return null
        if (deviceId.isEmpty() || deviceId.length > 80) return null
        val bodyPosition = obj["body_position"] as? String ?: return null
        if (bodyPosition !in POSITIONS) return null
        return PairingPayload(
            sessionId = sessionId,
            subjectRef = subjectRef,
            token = token,
            deviceId = deviceId,
            bodyPosition = bodyPosition,
        )
    }

    /**
     * Valida o conteúdo lido do QR. Exige HTTPS, host presente, rota `/capture.html` ou
     * `/spike.html`, sem query nem userinfo, e fragmento `#pair=<payload>` válido.
     * A base URL usada no envio é o esquema + host do QR (porta só se não for 443).
     */
    fun parseLink(raw: String): PairingLink? {
        val text = raw.trim()
        if (text.isEmpty()) return null
        val uri = try {
            URI(text)
        } catch (e: Exception) {
            return null
        }
        if (!uri.scheme.equals("https", ignoreCase = true)) return null
        if (uri.rawUserInfo != null || uri.rawQuery != null) return null
        val host = uri.host ?: return null
        if (host.isBlank()) return null
        val path = uri.rawPath ?: return null
        if (path != PATH_CAPTURE && path != PATH_SPIKE) return null
        val fragment = uri.rawFragment ?: return null
        if (!fragment.startsWith("pair=")) return null
        val payload = decodePayload(fragment.substring("pair=".length)) ?: return null
        val baseUrl = buildString {
            append("https://")
            append(host.lowercase())
            val port = uri.port
            if (port != -1 && port != 443) {
                append(':')
                append(port)
            }
        }
        return PairingLink(baseUrl = baseUrl, endpoint = path, payload = payload)
    }

    /** Parser JSON mínimo (objeto, lista, string, número, booleano e null) para JVM pura. */
    private class JsonValueParser(private val src: String) {
        private var pos = 0

        fun parseDocument(): Any? {
            val value = parseValue()
            skipWhitespace()
            if (pos != src.length) throw IllegalArgumentException("conteúdo extra")
            return value
        }

        private fun parseValue(): Any? {
            skipWhitespace()
            if (pos >= src.length) throw IllegalArgumentException("fim inesperado")
            return when (src[pos]) {
                '{' -> parseObject()
                '[' -> parseArray()
                '"' -> parseString()
                't' -> parseLiteral("true", true)
                'f' -> parseLiteral("false", false)
                'n' -> parseLiteral("null", null)
                else -> parseNumber()
            }
        }

        private fun parseObject(): Map<String, Any?> {
            expect('{')
            val result = LinkedHashMap<String, Any?>()
            skipWhitespace()
            if (peek('}')) {
                pos++
                return result
            }
            while (true) {
                skipWhitespace()
                val key = parseString()
                skipWhitespace()
                expect(':')
                result[key] = parseValue()
                skipWhitespace()
                when {
                    peek(',') -> pos++
                    peek('}') -> {
                        pos++
                        return result
                    }
                    else -> throw IllegalArgumentException("objeto inválido")
                }
            }
        }

        private fun parseArray(): List<Any?> {
            expect('[')
            val result = ArrayList<Any?>()
            skipWhitespace()
            if (peek(']')) {
                pos++
                return result
            }
            while (true) {
                result.add(parseValue())
                skipWhitespace()
                when {
                    peek(',') -> pos++
                    peek(']') -> {
                        pos++
                        return result
                    }
                    else -> throw IllegalArgumentException("lista inválida")
                }
            }
        }

        private fun parseString(): String {
            expect('"')
            val sb = StringBuilder()
            while (pos < src.length) {
                val ch = src[pos++]
                when {
                    ch == '"' -> return sb.toString()
                    ch == '\\' -> {
                        if (pos >= src.length) throw IllegalArgumentException("escape incompleto")
                        when (val esc = src[pos++]) {
                            '"' -> sb.append('"')
                            '\\' -> sb.append('\\')
                            '/' -> sb.append('/')
                            'b' -> sb.append('\b')
                            'f' -> sb.append('\u000C')
                            'n' -> sb.append('\n')
                            'r' -> sb.append('\r')
                            't' -> sb.append('\t')
                            'u' -> {
                                if (pos + 4 > src.length) throw IllegalArgumentException("unicode incompleto")
                                val hex = src.substring(pos, pos + 4)
                                val code = hex.toIntOrNull(16)
                                    ?: throw IllegalArgumentException("unicode inválido")
                                sb.append(code.toChar())
                                pos += 4
                            }
                            else -> throw IllegalArgumentException("escape inválido: $esc")
                        }
                    }
                    ch.code < 0x20 -> throw IllegalArgumentException("controle em string")
                    else -> sb.append(ch)
                }
            }
            throw IllegalArgumentException("string sem fim")
        }

        private fun parseNumber(): Double {
            val start = pos
            if (peek('-')) pos++
            if (pos >= src.length || !src[pos].isDigit()) throw IllegalArgumentException("número inválido")
            if (src[pos] == '0') {
                pos++
            } else {
                while (pos < src.length && src[pos].isDigit()) pos++
            }
            if (peek('.')) {
                pos++
                if (pos >= src.length || !src[pos].isDigit()) throw IllegalArgumentException("decimal inválido")
                while (pos < src.length && src[pos].isDigit()) pos++
            }
            if (pos < src.length && (src[pos] == 'e' || src[pos] == 'E')) {
                pos++
                if (pos < src.length && (src[pos] == '+' || src[pos] == '-')) pos++
                if (pos >= src.length || !src[pos].isDigit()) throw IllegalArgumentException("expoente inválido")
                while (pos < src.length && src[pos].isDigit()) pos++
            }
            return src.substring(start, pos).toDoubleOrNull()
                ?: throw IllegalArgumentException("número inválido")
        }

        private fun parseLiteral(word: String, value: Any?): Any? {
            if (!src.startsWith(word, pos)) throw IllegalArgumentException("literal inválido")
            pos += word.length
            return value
        }

        private fun skipWhitespace() {
            while (pos < src.length && src[pos] in " \t\r\n") pos++
        }

        private fun peek(ch: Char): Boolean = pos < src.length && src[pos] == ch

        private fun expect(ch: Char) {
            if (!peek(ch)) throw IllegalArgumentException("esperado $ch")
            pos++
        }
    }
}
