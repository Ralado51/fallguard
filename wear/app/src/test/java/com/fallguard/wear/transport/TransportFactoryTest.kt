package com.fallguard.wear.transport

import org.junit.Assert.assertEquals
import org.junit.Test

/** VIA_PHONE está desligado (sem receptor no celular): sempre resolve para HTTPS_DIRECT. */
class TransportFactoryTest {
    @Test
    fun viaPhoneRequestFallsBackToHttpsDirect() {
        assertEquals("HTTPS_DIRECT", TransportFactory.effectiveTransport("VIA_PHONE"))
    }

    @Test
    fun httpsDirectStaysHttpsDirect() {
        assertEquals("HTTPS_DIRECT", TransportFactory.effectiveTransport("HTTPS_DIRECT"))
    }

    @Test
    fun unknownTransportFallsBackToHttpsDirect() {
        assertEquals("HTTPS_DIRECT", TransportFactory.effectiveTransport("QUALQUER"))
    }
}
