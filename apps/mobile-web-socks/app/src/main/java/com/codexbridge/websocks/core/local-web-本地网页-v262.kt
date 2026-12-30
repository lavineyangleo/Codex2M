package com.codexbridge.websocks.core

import java.net.URI

object LocalWebTarget {
    fun accepts(uri: URI): Boolean {
        val host = uri.host?.lowercase()?.removePrefix("[")?.removeSuffix("]") ?: return false
        val loopback = host == "localhost" || host == "::1" ||
            (host.matches(Regex("127\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}")) && host.split('.').all { it.toInt() in 0..255 })
        return uri.scheme == "http" && uri.rawUserInfo == null && loopback &&
            (uri.port == -1 || uri.port in 1..65535) && uri.port !in listOf(3000, 5659)
    }

    fun origin(uri: URI): String = "${uri.scheme}://${uri.host?.lowercase()}:${if (uri.port == -1) 80 else uri.port}"
}
