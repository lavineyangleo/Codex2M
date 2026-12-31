package com.codexbridge.websocks.core

import java.net.IDN
import java.net.URI
import java.net.URLDecoder
import java.util.UUID

class TunnelProfile(
    val id: String = UUID.randomUUID().toString(),
    val name: String,
    val webUrl: String,
    val direct: Boolean = false,
    val proxyHost: String = "",
    val proxyPort: Int = 1080,
    val username: String = "",
    val password: String = ""
) {
    val target: URI get() = URI(webUrl)
    val targetHost: String get() = normalizeHost(target.host)
    val targetPort: Int get() = if (target.port != -1) target.port else if (target.scheme == "https") 443 else 80

    fun validate(): TunnelProfile {
        require(name.isNotBlank() && name.length <= 80) { "请填写隧道名称（不超过 80 字）" }
        require(webUrl.length <= 4096) { "网页地址过长" }
        val url = try { URI(webUrl) } catch (_: Exception) { throw IllegalArgumentException("网页地址格式不正确") }
        require(url.scheme in listOf("http", "https") && !url.host.isNullOrBlank() && url.rawUserInfo == null) {
            "请填写完整 http:// 或 https:// 网页地址，地址中不能包含账号密码"
        }
        require(url.port == -1 || url.port in 1..65535) { "网页端口必须在 1–65535 之间" }
        normalizeHost(url.host)
        if (!direct) {
            rejectExample(normalizeHost(proxyHost), username, password)
            require(proxyPort in 1..65535) { "SOCKS5 端口必须在 1–65535 之间" }
            require(username.toByteArray(Charsets.UTF_8).size <= 255 && password.toByteArray(Charsets.UTF_8).size <= 255) {
                "SOCKS5 账号与密码各自不能超过 255 个 UTF-8 字节"
            }
            require((username.isEmpty() && password.isEmpty()) || (username.isNotEmpty() && password.isNotEmpty())) {
                "认证需要同时填写用户名和密码；无需认证时两项留空"
            }
        }
        return this
    }

    fun allows(host: String, port: Int): Boolean = normalizeHost(host) == targetHost && port == targetPort
    fun allows(url: URI): Boolean = url.scheme in listOf("http", "https") && url.rawUserInfo == null &&
        !url.host.isNullOrBlank() && url.scheme == target.scheme &&
        allows(url.host, if (url.port != -1) url.port else if (url.scheme == "https") 443 else 80)

    override fun toString(): String = "TunnelProfile($id, direct=$direct)"

    companion object {
        const val SOCKS_EXAMPLE = "socks5://YOUR_USER:YOUR_PASSWORD@proxy.invalid:1080"

        private fun rejectExample(host: String, user: String, password: String) {
            require(!host.endsWith(".invalid", ignoreCase = true) &&
                !user.equals("YOUR_USER", ignoreCase = true) && !password.equals("YOUR_PASSWORD", ignoreCase = true)) {
                "这只是格式示例，请换成自己的 SOCKS5 服务器、端口和认证信息。"
            }
        }

        fun normalizeHost(raw: String): String {
            val host = raw.trim().removePrefix("[").removeSuffix("]")
            require(host.isNotBlank() && host.length <= 253 && host.none { it.isWhitespace() || it in "/@?#\\%" }) {
                "请输入有效主机名或 IP，不要在主机栏填写协议、路径或端口"
            }
            if (host.contains(':')) {
                require(host.matches(Regex("[0-9a-fA-F:.]+"))) { "IPv6 地址格式不正确" }
                require(URI("http://[$host]/").host != null) { "IPv6 地址格式不正确" }
                return host.lowercase()
            }
            return IDN.toASCII(host, IDN.USE_STD3_ASCII_RULES).lowercase().removeSuffix(".")
        }

        fun importSocks(raw: String): ProxyAddress {
            val uri = try { URI(raw.trim()) } catch (_: Exception) { throw IllegalArgumentException("SOCKS5 链接格式不正确") }
            require(uri.scheme in listOf("socks5", "socks5h") && !uri.host.isNullOrBlank() &&
                uri.rawQuery == null && uri.rawFragment == null && uri.rawPath in listOf("", "/")) {
                "格式应为 socks5://主机:端口 或 socks5://用户名:密码@主机:端口"
            }
            val port = if (uri.port == -1) 1080 else uri.port
            require(port in 1..65535) { "SOCKS5 端口必须在 1–65535 之间" }
            val parts = uri.rawUserInfo?.split(':', limit = 2)
            require(parts == null || parts.size == 2) { "认证链接需要用户名与密码" }
            fun decode(s: String) = URLDecoder.decode(s.replace("+", "%2B"), "UTF-8")
            val proxy = ProxyAddress(normalizeHost(uri.host), port, parts?.get(0)?.let(::decode) ?: "", parts?.get(1)?.let(::decode) ?: "")
            rejectExample(proxy.host, proxy.username, proxy.password)
            return proxy
        }
    }
}

class ProxyAddress(val host: String, val port: Int, val username: String, val password: String)
