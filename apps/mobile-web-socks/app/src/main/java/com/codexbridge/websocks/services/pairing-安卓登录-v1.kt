package com.codexbridge.websocks.services

import android.webkit.CookieManager
import com.codexbridge.websocks.core.PairingLinks
import com.codexbridge.websocks.infra.PairingResponse
import org.json.JSONObject

object AndroidPairing {
    fun validate(response: PairingResponse): String {
        val body = runCatching { JSONObject(response.body) }.getOrNull()
        if (response.status != 200 || body?.optBoolean("ok") != true) {
            val error = body?.optString("error")?.takeIf { it.isNotBlank() }?.take(180)
            throw IllegalStateException(error ?: "配对失败（HTTP ${response.status}），请检查电脑入口及连接码")
        }
        check(response.cookies.size == 1) { "电脑未返回有效登录凭证，请重新配对" }
        return response.cookies.single()
    }

    // Must run on the main thread. A fragment token/code never enters WebView history or persistent profiles.
    fun installCookie(webUrl: String, cookie: String, completed: (Boolean) -> Unit) {
        val manager = CookieManager.getInstance()
        manager.setAcceptCookie(true)
        manager.setCookie(PairingLinks.origin(webUrl), cookie) { accepted ->
            manager.flush()
            completed(accepted)
        }
    }
}
