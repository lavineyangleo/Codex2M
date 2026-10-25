package com.codexbridge.websocks.probe

import com.codexbridge.websocks.core.TunnelProfile
import com.codexbridge.websocks.infra.LoopbackForwarder
import java.io.File
import java.util.Properties

/** Runs the exact production transport against user-supplied real servers; never generates responses. */
object TunnelProbe {
    @JvmStatic fun main(args: Array<String>) {
        val config = Properties().apply { File(requireNotNull(System.getenv("CODEX2M_PROBE_CONFIG"))).reader(Charsets.UTF_8).use { load(it) } }
        val profile = TunnelProfile(name = "live-verification", webUrl = config.getProperty("webUrl"),
            direct = config.getProperty("direct", "false").toBoolean(), proxyHost = config.getProperty("proxyHost", ""),
            proxyPort = config.getProperty("proxyPort", "1080").toInt(), username = config.getProperty("username", ""), password = config.getProperty("password", ""))
        LoopbackForwarder(profile).use { proxy ->
            File(config.getProperty("portFile")).writeText(proxy.port.toString())
            println("Production tunnel ready on loopback; destination restricted; no direct fallback.")
            val stop = File(config.getProperty("stopFile"))
            while (!stop.exists()) Thread.sleep(200)
            println("connections=${proxy.connections.get()} bytesUp=${proxy.bytesUp.get()} bytesDown=${proxy.bytesDown.get()}")
        }
    }
}
