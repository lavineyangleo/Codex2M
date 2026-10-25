package com.codexbridge.websocks.web

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import com.codexbridge.websocks.core.TunnelProfile
import com.codexbridge.websocks.core.PairingLinks
import com.codexbridge.websocks.core.PairingCredential
import com.codexbridge.websocks.infra.LoopbackForwarder
import com.codexbridge.websocks.infra.PairingTransport
import com.codexbridge.websocks.services.AndroidPairing
import com.codexbridge.websocks.services.AppUpdater
import com.codexbridge.websocks.BuildConfig
import com.codexbridge.websocks.infra.ProfileVault
import com.codexbridge.websocks.services.TunnelHttp
import com.codexbridge.websocks.services.TunnelSession
import java.io.ByteArrayInputStream
import java.net.URI
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private lateinit var vault: ProfileVault
    private lateinit var session: TunnelSession
    private lateinit var updater: AppUpdater
    private var profiles = mutableListOf<TunnelProfile>()
    private var selectedId: String? = null
    private var browser: WebView? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private val jobs = Executors.newFixedThreadPool(2)
    private var formGeneration = 0
    private var pendingDownload: Download? = null
    private var pairingForwarder: LoopbackForwarder? = null
    private var screen = "home"
    private val updateTimer = android.os.Handler(android.os.Looper.getMainLooper())
    private val updateTick = object : Runnable {
        override fun run() {
            if (screen == "workspace") selectedProfile()?.let { updater.check(it) }
            updateTimer.postDelayed(this, 60000)
        }
    }
    private val connectivity by lazy { getSystemService(android.net.ConnectivityManager::class.java) }
    private var networkRegistered = false
    private var lastNetwork: android.net.Network? = null
    private val networkCallback = object : android.net.ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: android.net.Network) {
            runOnUiThread {
                if (isDestroyed || lastNetwork == network) return@runOnUiThread
                lastNetwork = network
                val view = browser ?: return@runOnUiThread
                val profile = selectedProfile() ?: return@runOnUiThread
                if (screen != "workspace") return@runOnUiThread
                try {
                    session.start(profile) {
                        if (browser === view && !isDestroyed) {
                            view.evaluateJavascript("window.dispatchEvent(new Event('online'));", null)
                        }
                    }
                } catch (error: Exception) { toast(message(error)) }
            }
        }
        override fun onLost(network: android.net.Network) {
            runOnUiThread { if (lastNetwork == network) lastNetwork = null }
        }
    }
    private val glass by lazy { GlassUi(this) }
    private val accent get() = glass.ink
    private val ink get() = glass.ink
    private val canvasColor get() = glass.canvas
    private class Download(val url: String, val cookie: String?, val userAgent: String?, val proxy: com.codexbridge.websocks.infra.LoopbackForwarder)

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        glass.systemBars()
        vault = ProfileVault(this)
        session = TunnelSession(this)
        updater = AppUpdater(this)
        lastNetwork = connectivity.activeNetwork
        connectivity.registerDefaultNetworkCallback(networkCallback)
        networkRegistered = true
        try {
            val saved = vault.read(); profiles = saved.first; selectedId = saved.second
            showHome()
        } catch (_: Exception) {
            AlertDialog.Builder(this).setTitle("无法读取已保存的配置")
                .setMessage("设备密钥可能已改变。可清除本应用的连接配置后重新填写；原配置不会自动被覆盖。")
                .setPositiveButton("清除并重新配置") { _, _ -> vault.reset(); showHome() }
                .setNegativeButton("退出") { _, _ -> finish() }.setCancelable(false).show()
        }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun column(): LinearLayout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    private fun label(text: String, size: Float = 14f) = TextView(this).apply {
        this.text = text; textSize = size; setTextColor(ink); setPadding(0, dp(10), 0, dp(6))
    }
    private fun button(text: String, action: () -> Unit): Button = glass.button(text, action = action)
    private fun input(parent: LinearLayout, title: String, placeholder: String, value: String = "", password: Boolean = false): EditText {
        parent.addView(label(title))
        return EditText(this).apply {
            hint = placeholder; setText(value); textSize = 16f; setSingleLine(true)
            setTextColor(ink); setHintTextColor(glass.muted); background = glass.surface(16); setPadding(dp(14), dp(10), dp(14), dp(10))
            isSaveEnabled = false; importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
            inputType = if (password) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD else
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            parent.addView(this, LinearLayout.LayoutParams(-1, dp(52)))
        }
    }

    private fun disposeBrowser() {
        updater.cancel()
        pairingForwarder?.close(); pairingForwarder = null
        fileCallback?.onReceiveValue(null); fileCallback = null
        pendingDownload = null
        browser?.let {
            it.settings.blockNetworkLoads = true; it.stopLoading()
            (it.parent as? ViewGroup)?.removeView(it)
            it.destroy()
        }
        browser = null
        session.close()
    }

    private fun showSettings() {
        disposeBrowser()
        screen = "settings"
        val generation = ++formGeneration
        val content = column().apply { setPadding(dp(24), dp(20), dp(24), dp(24)) }
        val scroll = ScrollView(this).apply { isFillViewport = true; background = glass.background(); addView(content) }
        setContentView(scroll)
        content.addView(BrandHeader.view(this))
        content.addView(button("← 返回扫码 / 配对码") { showHome() })
        content.addView(label("选择隧道，连接你的工作台", 16f))
        val spinner = Spinner(this)
        val choices = listOf("＋ 新增连接") + profiles.map { "${it.name} · ${if (it.direct) "直连" else "SOCKS5"}" }
        spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, choices)
        content.addView(spinner, LinearLayout.LayoutParams(-1, dp(56)))

        val name = input(content, "连接名称", "给这个连接起个名字")
        val web = input(content, "Codex2M 网页地址", "填写实际可访问的 http:// 或 https:// 地址")
        web.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
        val direct = Switch(this).apply { text = "直连（不经过 SOCKS5）"; setPadding(0, dp(12), 0, dp(12)) }
        content.addView(direct)
        val proxyFields = column()
        content.addView(proxyFields)
        val host = input(proxyFields, "SOCKS5 主机", "域名、IPv4 或 IPv6")
        val port = input(proxyFields, "端口", "1080", "1080").apply { inputType = InputType.TYPE_CLASS_NUMBER }
        val username = input(proxyFields, "用户名（可选）", "无需认证时留空")
        val password = input(proxyFields, "密码（可选）", "无需认证时留空", password = true)
        proxyFields.addView(button("导入 socks5:// 链接") {
            val entry = EditText(this).apply {
                hint = "socks5://用户名:密码@主机:端口"; isSaveEnabled = false
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
            }
            AlertDialog.Builder(this).setTitle("导入 SOCKS5").setView(entry)
                .setPositiveButton("导入") { _, _ ->
                    try {
                        val p = TunnelProfile.importSocks(entry.text.toString())
                        host.setText(p.host); port.setText(p.port.toString()); username.setText(p.username); password.setText(p.password)
                        toast("已填入代理信息，请填写网页地址")
                    } catch (e: Exception) { toast(message(e)) }
                }.setNegativeButton("取消", null).show()
        })
        val note = label("账号密码加密保存在本机。SOCKS5 需能访问上方网页；SOCKS5 本身不加密，公网请使用 HTTPS 或已有加密网络。", 12f)
        content.addView(note)
        direct.setOnCheckedChangeListener { _, checked -> proxyFields.visibility = if (checked) View.GONE else View.VISIBLE }
        var editingId: String? = null
        fun fill(index: Int) {
            val p = profiles.getOrNull(index - 1)
            editingId = p?.id
            name.setText(p?.name ?: ""); web.setText(p?.webUrl ?: "")
            direct.isChecked = p?.direct ?: false
            host.setText(p?.proxyHost ?: ""); port.setText((p?.proxyPort ?: 1080).toString())
            username.setText(p?.username ?: ""); password.setText(p?.password ?: "")
        }
        spinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) { fill(position) }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }
        val initial = profiles.indexOfFirst { it.id == selectedId } + 1
        spinner.setSelection(initial); fill(initial)

        fun draft(): TunnelProfile = TunnelProfile(
            id = editingId ?: java.util.UUID.randomUUID().toString(), name = name.text.toString().trim(),
            webUrl = web.text.toString().trim(), direct = direct.isChecked, proxyHost = host.text.toString().trim(),
            proxyPort = if (direct.isChecked) 1080 else port.text.toString().toIntOrNull() ?: 0,
            username = if (direct.isChecked) "" else username.text.toString(), password = if (direct.isChecked) "" else password.text.toString()
        ).validate()
        fun persist(p: TunnelProfile) {
            val next = profiles.filterNot { it.id == p.id }.toMutableList().apply { add(p) }
            vault.write(next, p.id)
            profiles = next; selectedId = p.id; editingId = p.id
        }
        val result = label("", 13f)
        content.addView(result)
        val actions = LinearLayout(this)
        content.addView(actions)
        actions.addView(button("保存连接") {
            try { persist(draft()); showSettings(); toast("连接已加密保存") } catch (e: Exception) { result.text = message(e) }
        }, LinearLayout.LayoutParams(0, dp(52), 1f))
        val check = button("检查连接") {}
        check.setOnClickListener {
            try {
                val p = draft(); check.isEnabled = false; result.text = "正在通过所选连接检查网页…"
                jobs.execute {
                    val outcome = runCatching { TunnelHttp.probe(p) }.fold({ it }, { message(it) })
                    runOnUiThread { if (!isDestroyed && formGeneration == generation) { result.text = outcome; check.isEnabled = true } }
                }
            } catch (e: Exception) { result.text = message(e) }
        }
        actions.addView(check, LinearLayout.LayoutParams(0, dp(52), 1f))
        content.addView(button("连接并打开工作台") {
            try { val p = draft(); persist(p); openWorkspace(p) } catch (e: Exception) { result.text = message(e) }
        }.apply { setTextColor(Color.WHITE); backgroundTintList = android.content.res.ColorStateList.valueOf(accent) }, LinearLayout.LayoutParams(-1, dp(56)))
        if (profiles.isNotEmpty()) content.addView(button("删除当前保存的连接") {
            val id = editingId ?: return@button
            AlertDialog.Builder(this).setTitle("删除此连接？").setMessage("将删除本机保存的地址及账号密码。")
                .setPositiveButton("删除") { _, _ ->
                    try {
                        val next = profiles.filterNot { it.id == id }.toMutableList()
                        vault.write(next, next.firstOrNull()?.id); profiles = next; selectedId = next.firstOrNull()?.id; showSettings()
                    } catch (e: Exception) { result.text = message(e) }
                }.setNegativeButton("取消", null).show()
        })
        content.addView(label("Codex2M v${BuildConfig.PRODUCT_VERSION} · 构建 ${BuildConfig.VERSION_CODE}", 12f))
    }

    private fun selectedProfile(): TunnelProfile? = profiles.find { it.id == selectedId }

    private fun saveProfile(profile: TunnelProfile) {
        val next = profiles.filterNot { it.id == profile.id }.toMutableList().apply { add(profile) }
        vault.write(next, profile.id); profiles = next; selectedId = profile.id
    }

    private fun showHome() {
        disposeBrowser(); formGeneration++; screen = "home"
        PairingHome(this, profiles, selectedId, BuildConfig.DEFAULT_WEB_URL,
            selected = { selectedId = it },
            scan = {
                try { PairingScanner.launch(this) }
                catch (_: Exception) { toast("无法打开相机，请检查相机权限，或使用配对码") }
            },
            pair = { origin, code ->
                try { beginPairing(PairingLinks.profile(origin, selectedProfile()), PairingCredential.code(code)) }
                catch (e: Exception) { toast(message(e)) }
            },
            open = {
                val profile = selectedProfile()
                if (profile != null) openWorkspace(profile) else toast("请先选择已保存的电脑，或扫码连接")
            }, settings = { showSettings() }, update = {
                val profile = selectedProfile()
                if (profile != null) updater.check(profile, manual = true) else toast("请先扫码连接电脑，再检查更新")
            }).show()
    }

    private fun beginPairing(profile: TunnelProfile, credential: PairingCredential) {
        disposeBrowser(); val generation = ++formGeneration; screen = "pairing"
        val panel = column().apply { setPadding(dp(24), dp(36), dp(24), dp(24)); setBackgroundColor(canvasColor) }
        panel.addView(label("正在连接电脑", 25f))
        panel.addView(label(PairingLinks.origin(profile.webUrl), 14f))
        val indicator = ProgressBar(this)
        panel.addView(indicator)
        val status = label("正在通过${if (profile.direct) "当前网络" else "所选 SOCKS5 隧道"}完成配对…", 15f)
        panel.addView(status)
        panel.addView(button("返回") { showHome() })
        panel.addView(button("连接设置") { showSettings() })
        setContentView(panel)
        val proxy = LoopbackForwarder(profile)
        pairingForwarder = proxy
        jobs.execute {
            val outcome = runCatching { proxy.use { AndroidPairing.validate(PairingTransport.redeem(it, credential)) } }
            runOnUiThread {
                if (isDestroyed || generation != formGeneration) return@runOnUiThread
                pairingForwarder = null; indicator.visibility = View.GONE
                outcome.fold(onSuccess = { cookie ->
                    status.text = "配对成功，正在打开聊天…"
                    AndroidPairing.installCookie(profile.webUrl, cookie) { accepted ->
                        if (!isDestroyed && generation == formGeneration) {
                            if (!accepted) status.text = "无法保存网页登录状态，请更新系统 WebView 后重试"
                            else try { saveProfile(profile); openWorkspace(profile) }
                            catch (e: Exception) { status.text = message(e) }
                        }
                    }
                }, onFailure = { status.text = message(it) })
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun openWorkspace(profile: TunnelProfile) {
        disposeBrowser(); formGeneration++; screen = "workspace"
        val root = column().apply { setBackgroundColor(canvasColor) }
        val progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal)
        root.addView(progress, LinearLayout.LayoutParams(-1, dp(3)))
        val error = label("正在建立连接…", 13f).apply { setPadding(dp(14), dp(8), dp(14), dp(8)) }
        error.setOnClickListener { openWorkspace(profile) }
        error.setOnLongClickListener { showHome(); true }
        root.addView(error)
        val view = WebView(this)
        browser = view
        view.settings.apply {
            blockNetworkLoads = true; javaScriptEnabled = true; domStorageEnabled = true
            allowFileAccess = false; allowContentAccess = true
            mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = android.webkit.WebSettings.LOAD_NO_CACHE
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = false
            userAgentString = "$userAgentString Codex2M/${BuildConfig.VERSION_CODE}"
        }
        view.setBackgroundColor(canvasColor)
        view.clearCache(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, false)
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                val nativeUri = runCatching { URI(request.url.toString()) }.getOrNull()
                if (nativeUri != null && profile.allows(nativeUri) && nativeUri.path.orEmpty().startsWith("/_codex2m/native/")) {
                    if (request.isForMainFrame && request.hasGesture()) {
                        when (nativeUri.path) {
                            "/_codex2m/native/check-update" -> updater.check(profile, manual = true)
                            "/_codex2m/native/connection-settings" -> v.post { showSettings() }
                            "/_codex2m/native/switch-computer" -> v.post { showHome() }
                        }
                    }
                    return true
                }
                if (!request.isForMainFrame) return !runCatching { profile.allows(URI(request.url.toString())) }.getOrDefault(false)
                return WorkspaceLinks.open(this@MainActivity, v, profile, request.url.toString(), request.hasGesture())
            }
            override fun shouldInterceptRequest(v: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (request.url.scheme !in listOf("http", "https")) return null
                val allowed = runCatching { profile.allows(URI(request.url.toString())) }.getOrDefault(false)
                return if (allowed) null else WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
            override fun onReceivedError(v: WebView, request: WebResourceRequest, reason: WebResourceError) {
                if (request.isForMainFrame) {
                    error.text = "连接中断，点此重试；返回键可切换电脑。"
                    error.visibility = View.VISIBLE
                }
            }
            override fun onReceivedHttpError(v: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (request.isForMainFrame && response.statusCode >= 500) {
                    error.text = "网页或隧道返回 HTTP ${response.statusCode}，请检查连接。"; error.visibility = View.VISIBLE
                }
            }
            override fun onReceivedSslError(v: WebView, handler: SslErrorHandler, sslError: android.net.http.SslError) {
                handler.cancel(); error.text = "HTTPS 证书校验失败，连接已停止。"; error.visibility = View.VISIBLE
            }
            override fun onPageFinished(v: WebView, url: String) {
                CookieManager.getInstance().flush()
                if (browser === v && runCatching { profile.allows(URI(url)) && URI(url).path.startsWith("/sessions") }.getOrDefault(false))
                    updater.check(profile)
            }
        }
        view.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(v: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: android.os.Message): Boolean {
                if (!isUserGesture) return false
                val popup = WebView(this@MainActivity)
                popup.settings.blockNetworkLoads = true
                popup.settings.allowFileAccess = false
                popup.settings.allowContentAccess = false
                popup.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(child: WebView, request: WebResourceRequest): Boolean {
                        if (request.isForMainFrame) {
                            val url = request.url.toString()
                            if (!WorkspaceLinks.open(this@MainActivity, view, profile, url, true)) view.loadUrl(url)
                            child.post { child.destroy() }
                        }
                        return true
                    }
                }
                val transport = resultMsg.obj as? WebView.WebViewTransport ?: run { popup.destroy(); return false }
                transport.webView = popup
                resultMsg.sendToTarget()
                view.postDelayed({ if (popup.parent == null) popup.destroy() }, 10000)
                return true
            }
            override fun onProgressChanged(v: WebView, value: Int) { progress.progress = value; progress.visibility = if (value == 100) View.GONE else View.VISIBLE }
            override fun onShowFileChooser(v: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null); fileCallback = callback
                return try { startActivityForResult(SystemAttachments.picker(params), 101); true }
                catch (_: Exception) { fileCallback = null; callback.onReceiveValue(null); true }
            }
        }
        view.setDownloadListener { url, userAgent, disposition, mime, _ ->
            val proxy = session.active ?: return@setDownloadListener
            if (!runCatching { profile.allows(URI(url)) }.getOrDefault(false)) { toast("只支持保存当前工作台的附件"); return@setDownloadListener }
            pendingDownload = Download(url, CookieManager.getInstance().getCookie(url), userAgent, proxy)
            try {
                startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = mime?.takeIf { it.contains('/') } ?: "application/octet-stream"
                    putExtra(Intent.EXTRA_TITLE, android.webkit.URLUtil.guessFileName(url, disposition, mime))
                }, 102)
            } catch (_: Exception) { pendingDownload = null; toast("无法打开系统文件保存界面") }
        }
        root.addView(view, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        try {
            session.start(profile) {
                if (browser === view) { view.settings.blockNetworkLoads = false; error.visibility = View.GONE; view.loadUrl(profile.webUrl) }
            }
        } catch (e: Exception) { error.text = message(e); error.visibility = View.VISIBLE }
    }

    @Deprecated("Platform activity result API retained for a dependency-light shell")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == PairingScanner.REQUEST_CODE) {
            val scanned = PairingScanner.result(resultCode, data)
            if (scanned != null) try {
                val invitation = PairingLinks.scan(scanned)
                beginPairing(PairingLinks.profile(invitation, selectedProfile()), invitation.credential)
            } catch (e: Exception) { toast(message(e)) }
            else if (data?.getBooleanExtra("MISSING_CAMERA_PERMISSION", false) == true) toast("未授权相机，请使用配对码，或在系统设置允许相机权限")
            return
        }
        if (requestCode == 101) { fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data)); fileCallback = null }
        if (requestCode == 102) {
            val download = pendingDownload; pendingDownload = null
            val destination = data?.data
            if (resultCode != RESULT_OK || destination == null || download == null) return
            toast("正在通过当前隧道保存附件…")
            jobs.execute {
                val result = runCatching {
                    var url = download.url
                    var completed = false
                    for (attempt in 0..5) {
                        val connection = TunnelHttp.open(download.proxy, url, download.cookie, download.userAgent)
                        try {
                            val code = connection.responseCode
                            if (code in listOf(301, 302, 303, 307, 308)) {
                                url = URI(url).resolve(connection.getHeaderField("Location") ?: error("缺少下载跳转地址")).toString()
                                continue
                            }
                            check(code in 200..299) { "附件下载返回 HTTP $code" }
                            contentResolver.openOutputStream(destination, "wt").use { output ->
                                checkNotNull(output) { "无法写入所选文件" }
                                connection.inputStream.use { it.copyTo(output) }
                            }
                            completed = true; break
                        } finally { connection.disconnect() }
                    }
                    check(completed) { "附件跳转次数过多" }
                }
                if (result.isFailure) runCatching { android.provider.DocumentsContract.deleteDocument(contentResolver, destination) }
                runOnUiThread { if (!isDestroyed) toast(result.fold({ "附件已保存" }, { "保存失败：${message(it)}" })) }
            }
        }
    }

    @Deprecated("Back handling for platform Activity")
    override fun onBackPressed() {
        val view = browser
        if (view?.canGoBack() == true) view.goBack() else if (screen != "home") showHome() else super.onBackPressed()
    }
    override fun onPause() { updateTimer.removeCallbacks(updateTick); updater.onPause(); browser?.onPause(); CookieManager.getInstance().flush(); super.onPause() }
    override fun onResume() {
        super.onResume(); browser?.onResume(); updater.onResume()
        if (screen == "workspace") selectedProfile()?.let { updater.check(it) }
        updateTimer.removeCallbacks(updateTick); updateTimer.postDelayed(updateTick, 60000)
    }
    override fun onDestroy() { if (networkRegistered) { connectivity.unregisterNetworkCallback(networkCallback); networkRegistered = false }; updateTimer.removeCallbacks(updateTick); formGeneration++; disposeBrowser(); updater.close(); jobs.shutdownNow(); super.onDestroy() }
    private fun toast(text: String) { Toast.makeText(this, text, Toast.LENGTH_LONG).show() }
    private fun message(error: Throwable): String = when (error) {
        is java.net.SocketTimeoutException -> "连接超时，请检查代理、目标地址及网络"
        is java.net.ConnectException -> "连接被拒绝，请检查主机与端口"
        is java.net.UnknownHostException -> "无法解析代理或直连主机名"
        is javax.net.ssl.SSLException -> "HTTPS 证书或握手校验失败"
        else -> error.message?.take(160) ?: "连接失败，请检查配置"
    }
}
