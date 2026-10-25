package com.codexbridge.websocks.core

import java.net.URI
import java.net.URLDecoder

class PairingInvitation(val origin: String, val credential: PairingCredential, val proxy: ProxyAddress? = null)

class PairingCredential private constructor(val kind: String, private val value: String) {
    fun requestBody(): String = "{\"$kind\":\"$value\",\"deviceName\":\"codex2m Android\"}"
    override fun toString() = "PairingCredential($kind, redacted)"

    companion object {
        fun code(raw: String): PairingCredential {
            val code = raw.trim()
            require(code.matches(Regex("[A-Za-z0-9_-]{6,32}")) ||
                (code.matches(Regex("[0-9\\s-]+")) && code.replace(Regex("[\\s-]"), "").matches(Regex("(?:[0-9]{6}|[0-9]{8})")))) {
                "请输入电脑显示的 6 位数字配对码"
            }
            // Preserve custom-code case and hyphens. Only spaced numeric codes need normalization.
            return PairingCredential("code", if (code.any { it.isWhitespace() }) code.replace(Regex("[\\s-]"), "") else code)
        }
        fun token(value: String): PairingCredential {
            require(value.matches(Regex("[A-Za-z0-9_-]{43}"))) { "二维码中的配对凭证无效，请重新生成" }
            return PairingCredential("token", value)
        }
    }
}

object PairingLinks {
    fun origin(raw: String): String {
        val url = try { URI(raw.trim()) } catch (_: Exception) { throw IllegalArgumentException("电脑地址格式不正确") }
        require(url.scheme in listOf("http", "https") && !url.host.isNullOrBlank() && url.rawUserInfo == null &&
            (url.port == -1 || url.port in 1..65535)) { "请输入完整的 http:// 或 https:// 电脑地址" }
        TunnelProfile.normalizeHost(url.host)
        return URI(url.scheme, null, url.host, url.port, null, null, null).toASCIIString()
    }

    fun scan(raw: String): PairingInvitation {
        require(raw.length <= 4096) { "二维码内容过长，请扫描电脑上的聊天配对二维码" }
        val uri = try { URI(raw.trim()) } catch (_: Exception) { throw IllegalArgumentException("这不是电脑聊天配对二维码") }
        val origin = origin(raw)
        require(uri.rawPath == "/pair" && uri.rawQuery == null) { "请扫描电脑“连接手机”页的聊天二维码，不是安装或网络配置二维码" }
        val entries = (uri.rawFragment ?: "").split('&').map { entry ->
            val parts = entry.split('=', limit = 2)
            require(parts.size == 2 && parts[0] in listOf("token", "socks5")) { "二维码包含未知连接参数" }
            parts[0] to URLDecoder.decode(parts[1], "UTF-8")
        }
        val fields = entries.toMap()
        require(fields.size == entries.size && fields.containsKey("token")) { "二维码包含重复或缺失的配对参数" }
        val proxy = fields["socks5"]?.let { TunnelProfile.importSocks(it) }
        return PairingInvitation(origin, PairingCredential.token(fields.getValue("token")), proxy)
    }

    fun profile(invitation: PairingInvitation, existing: TunnelProfile?): TunnelProfile {
        val base = profile(invitation.origin, existing)
        val proxy = invitation.proxy ?: return TunnelProfile(base.id, base.name, base.webUrl, true, "", 1080, "", "").validate()
        return TunnelProfile(base.id, base.name, base.webUrl, false,
            proxy.host, proxy.port, proxy.username, proxy.password).validate()
    }

    fun profile(targetOrigin: String, existing: TunnelProfile?): TunnelProfile {
        val target = origin(targetOrigin)
        return TunnelProfile(
            id = if (existing != null && origin(existing.webUrl) == target) existing.id else java.util.UUID.randomUUID().toString(),
            name = if (existing != null && origin(existing.webUrl) == target) existing.name else "电脑 · ${URI(target).host}",
            webUrl = "$target/sessions", direct = existing?.direct ?: true,
            proxyHost = existing?.proxyHost ?: "", proxyPort = existing?.proxyPort ?: 1080,
            username = existing?.username ?: "", password = existing?.password ?: ""
        ).validate()
    }
}
