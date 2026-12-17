package com.fallguard.mobile.core

/** Serializador JSON mínimo (sem dependências) para manter a lógica testável em JVM pura. */
object Json {
    fun quote(value: String): String {
        val sb = StringBuilder(value.length + 2)
        sb.append('"')
        for (ch in value) {
            when (ch) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> if (ch.code < 0x20) sb.append("\\u%04x".format(ch.code)) else sb.append(ch)
            }
        }
        sb.append('"')
        return sb.toString()
    }

    fun number(value: Double): String {
        require(!value.isNaN() && !value.isInfinite()) { "número não finito" }
        return if (value == Math.floor(value) && Math.abs(value) < 1e15) {
            value.toLong().toString()
        } else {
            value.toString()
        }
    }

    fun scalar(value: Any?): String = when (value) {
        null -> "null"
        is String -> quote(value)
        is Boolean -> value.toString()
        is Int -> value.toString()
        is Long -> value.toString()
        is Double -> number(value)
        is Float -> number(value.toDouble())
        else -> throw IllegalArgumentException("escalar não suportado: ${value::class}")
    }
}
