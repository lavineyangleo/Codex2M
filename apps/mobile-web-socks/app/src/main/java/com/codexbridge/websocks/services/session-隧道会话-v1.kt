package com.codexbridge.websocks.services

import android.content.Context
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import com.codexbridge.websocks.core.TunnelProfile
import com.codexbridge.websocks.infra.LoopbackForwarder
import com.codexbridge.websocks.infra.SocksConnector
import java.io.Closeable
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.Socket
import java.net.URI

class TunnelSession(private val context: Context) : Closeable {
    private var forwarder: LoopbackForwarder? = null
    private var generation = 0
    val active: LoopbackForwarder? get() = forwarder

    fun start(profile: TunnelProfile, ready: () -> Unit) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE))
            throw IllegalStateException("请先更新 Android System WebView 或 Chrome，当前组件不支持应用内隧道")
        close()
        val current = generation
        val proxy = LoopbackForwarder(profile.validate())
        forwarder = proxy
        // Even direct mode uses the restricted loopback forwarder. No fallback or implicit loopback bypass.
        val config = ProxyConfig.Builder().addProxyRule("http://127.0.0.1:${proxy.port}").removeImplicitRules().build()
        try {
            ProxyController.getInstance().setProxyOverride(config, { task -> android.os.Handler(context.mainLooper).post(task) }) {
                if (current == generation && forwarder === proxy) ready()
            }
        } catch (error: Exception) { close(); throw error }
    }

    override fun close() {
        generation++
        forwarder?.close()
        forwarder = null
        // Keep the last override pointed at a closed port until a new override is installed.
        // Clearing it here would permit stale WebView requests to escape through the system route.
    }
}

object TunnelHttp {
    fun open(forwarder: LoopbackForwarder, url: String, cookie: String? = null, userAgent: String? = null): HttpURLConnection {
        require(forwarder.profile.allows(URI(url))) { "仅允许访问当前配置的网页地址" }
        return (URI(url).toURL().openConnection(Proxy(Proxy.Type.HTTP, InetSocketAddress("127.0.0.1", forwarder.port))) as HttpURLConnection).apply {
            connectTimeout = 15_000; readTimeout = 30_000; instanceFollowRedirects = false
            setRequestProperty("Connection", "close")
            if (!cookie.isNullOrEmpty()) setRequestProperty("Cookie", cookie)
            if (!userAgent.isNullOrEmpty()) setRequestProperty("User-Agent", userAgent)
        }
    }

    fun probe(profile: TunnelProfile): String {
        val start = System.nanoTime()
        Socket().use { SocksConnector.connect(it, profile, profile.targetHost, profile.targetPort) }
        LoopbackForwarder(profile).use { proxy ->
            val connection = open(proxy, profile.webUrl)
            try {
                val code = connection.responseCode
                require(code in 200..399 || code in listOf(401, 403)) { "网页返回 HTTP $code，请检查目标地址" }
                val ms = (System.nanoTime() - start) / 1_000_000
                return "${if (profile.direct) "直连" else "SOCKS5 隧道"}可用 · HTTP $code · ${ms} ms"
            } finally { connection.disconnect() }
        }
    }
}
