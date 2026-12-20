package com.fallguard.wear.core

import java.net.URI
import java.security.SecureRandom

/** Sessão recebida do celular pelo Data Layer (`/fallguard/pair`). */
data class WearPairPayload(
    val baseUrl: String,
    val sessionId: String,
    val subjectRef: String,
    val token: String,
    val bodyPosition: String,
)

/**
 * Validação da mensagem celular → relógio com as mesmas regras de
 * `android/app/src/main/java/com/fallguard/mobile/core/Pairing.kt`:
 * base HTTPS (esquema + host), regex de `session_id`/`subject_ref`/`token`, posição da lista
 * (no relógio precisa ser `WRIST`), `v=1`. Token só em memória; nada é logado.
 */
object WearPairing {
    const val PATH = "/fallguard/pair"
    const val EXPECTED_BODY_POSITION = "WRIST"

    val POSITIONS = listOf(
        "POCKET", "HAND", "UNKNOWN", "TRUNK", "CHEST", "WAIST", "WRIST", "FULL_BODY",
    )

    private val ID_RE = Regex("^[A-Za-z0-9._:-]{1,80}$")
    private val TOKEN_RE = Regex("^[A-Za-z0-9._-]{8,200}$")
    private const val DEVICE_ID_PREFIX = "wear-"

    /** `device_id` do relógio: prefixo próprio + 4 dígitos hexadecimais aleatórios. */
    fun generateDeviceId(random: SecureRandom = SecureRandom()): String {
        val sb = StringBuilder(DEVICE_ID_PREFIX)
        repeat(4) { sb.append("0123456789abcdef"[random.nextInt(16)]) }
        return sb.toString()
    }

    fun parseMessage(raw: String): WearPairPayload? {
        val obj = try {
            JsonParser(raw).parseDocument() as? Map<*, *> ?: return null
        } catch (e: IllegalArgumentException) {
            return null
        }
        val v = obj["v"] as? Double ?: return null
        if (v != 1.0) return null
        val baseRaw = obj["base_url"] as? String ?: return null
        val baseUrl = normalizeBaseUrl(baseRaw) ?: return null
        val sessionId = obj["session_id"] as? String ?: return null
        if (!ID_RE.matches(sessionId)) return null
        val subjectRef = obj["subject_ref"] as? String ?: return null
        if (!ID_RE.matches(subjectRef)) return null
        val token = obj["token"] as? String ?: return null
        if (!TOKEN_RE.matches(token)) return null
        val bodyPosition = obj["body_position"] as? String ?: return null
        if (bodyPosition !in POSITIONS || bodyPosition != EXPECTED_BODY_POSITION) return null
        return WearPairPayload(baseUrl, sessionId, subjectRef, token, bodyPosition)
    }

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

    /** Parser JSON mínimo (objeto, lista, string, número, booleano e null) para JVM pura. */
    private class JsonParser(private val src: String) {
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
                                val code = src.substring(pos, pos + 4).toIntOrNull(16)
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
