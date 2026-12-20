package com.fallguard.mobile.core

/**
 * Único ponto de passagem do token de sessão entre a tela e o serviço, só em memória do
 * processo: nunca em log, Toast, arquivo, SharedPreferences ou extra de Intent. O serviço
 * retira o valor (`takeToken`) e o mantém apenas no próprio campo durante a coleta.
 */
object SessionMemory {
    @Volatile
    private var token: String = ""

    fun putToken(value: String) {
        token = value
    }

    fun takeToken(): String {
        val current = token
        token = ""
        return current
    }

    fun clear() {
        token = ""
    }
}
