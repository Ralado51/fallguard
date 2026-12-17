package com.fallguard.wear.core

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Serializador JSON mínimo e determinístico (sem dependências Android) para o envelope v2.
 * Só escreve os tipos permitidos pelo contrato: string, number, boolean, null, list, map.
 */
object Json {
    fun quote(s: String): String = buildString(s.length + 2) {
        append('"')
        for (c in s) {
            when (c) {
                '"' -> append("\\\"")
                '\\' -> append("\\\\")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                '\b' -> append("\\b")
                '\u000C' -> append("\\f")
                else -> if (c < ' ') append(String.format("\\u%04x", c.code)) else append(c)
            }
        }
        append('"')
    }

    fun value(v: Any?): String = when (v) {
        null -> "null"
        is String -> quote(v)
        is Boolean -> v.toString()
        is Int, is Long -> v.toString()
        is Double -> if (v.isFinite()) v.toString() else "null"
        is Float -> if (v.isFinite()) v.toString() else "null"
        is Map<*, *> -> v.entries.joinToString(",", "{", "}") { (k, vv) ->
            quote(k.toString()) + ":" + value(vv)
        }
        is List<*> -> v.joinToString(",", "[", "]") { value(it) }
        else -> quote(v.toString())
    }
}

object Iso8601 {
    private val FORMATTER: DateTimeFormatter =
        DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)

    fun formatUtc(epochMs: Long): String = FORMATTER.format(Instant.ofEpochMilli(epochMs))
}
