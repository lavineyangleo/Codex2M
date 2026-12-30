package com.codexbridge.websocks.web

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.graphics.Color
import android.view.View
import android.view.Window
import android.webkit.*
import android.widget.*
import com.codexbridge.websocks.core.LocalWebTarget
import com.codexbridge.websocks.infra.LoopbackForwarder
import java.io.ByteArrayInputStream
import java.net.URI

/** Separate WebView, no JS/native bridge. Workspace WebView and its draft stay alive. */
@SuppressLint("SetJavaScriptEnabled")
class LocalWebPreview(
    private val activity: Activity,
    private val url: String,
    private val credential: String,
    private val transport: () -> LoopbackForwarder?
) {
    private fun dp(value: Int) = (value * activity.resources.displayMetrics.density).toInt()
    private val origin = LocalWebTarget.origin(URI(url))
    private val glass = GlassUi(activity)
    private val web = WebView(activity)
    private val error = TextView(activity)
    private val progress = ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal)
    private var closed = false
    private val dialog = object : Dialog(activity) {
        @Deprecated("Platform back callback")
        override fun onBackPressed() { if (web.canGoBack()) web.goBack() else dismiss() }
    }
    private fun allowed(raw: String): Boolean = runCatching {
        val uri = URI(raw)
        LocalWebTarget.accepts(uri) && LocalWebTarget.origin(uri) == origin
    }.getOrDefault(false)
    fun reconnect() { if (!closed) transport()?.allowLocalPreview(url, credential) }

    init {
        require(LocalWebTarget.accepts(URI(url)))
        requireNotNull(transport()) { "请先连接电脑" }.allowLocalPreview(url, credential)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val root = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL; background = glass.background() }
        val bar = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL; setPadding(8, 8, 8, 8) }
        bar.addView(glass.button("‹", action = { if (web.canGoBack()) web.goBack() else close() }).apply { contentDescription = "返回" }, LinearLayout.LayoutParams(dp(48), dp(48)))
        val title = TextView(activity).apply { text = "电脑网页"; setTextColor(glass.ink); textSize = 16f; maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END; gravity = android.view.Gravity.CENTER_VERTICAL }
        bar.addView(title, LinearLayout.LayoutParams(0, dp(48), 1f))
        bar.addView(glass.button("↻", action = { error.visibility = View.GONE; reconnect(); web.reload() }).apply { contentDescription = "刷新网页" }, LinearLayout.LayoutParams(dp(48), dp(48)))
        bar.addView(glass.button("×", action = { close() }).apply { contentDescription = "关闭预览，返回聊天" }, LinearLayout.LayoutParams(dp(48), dp(48)))
        root.addView(bar)
        root.addView(progress, LinearLayout.LayoutParams(-1, 4))
        error.apply { setTextColor(Color.rgb(170, 40, 35)); textSize = 14f; setPadding(16, 12, 16, 12); visibility = View.GONE; setOnClickListener { visibility = View.GONE; reconnect(); web.reload() } }
        root.addView(error)
        web.settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true
            allowFileAccess = false; allowContentAccess = false
            setSupportMultipleWindows(false); javaScriptCanOpenWindowsAutomatically = false
            builtInZoomControls = true; displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, value: Int) { progress.progress = value; progress.visibility = if (value == 100) View.GONE else View.VISIBLE }
            override fun onReceivedTitle(view: WebView, value: String?) { title.text = value?.takeIf { it.isNotBlank() } ?: "电脑网页" }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (allowed(request.url.toString())) return false
                if (request.isForMainFrame) Toast.makeText(activity, "请从聊天中打开这个网页，当前预览保留在原服务内", Toast.LENGTH_SHORT).show()
                return true
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                return if (allowed(request.url.toString())) null else WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, reason: WebResourceError) {
                if (request.isForMainFrame) showError("电脑网页暂时无法连接，点击这里重试")
            }
            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (request.isForMainFrame) showError(if (response.statusCode == 401) "连接已过期，请关闭预览后从聊天重新打开" else "电脑网页返回 HTTP ${response.statusCode}，点击这里重试")
            }
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: android.net.http.SslError) { handler.cancel() }
        }
        root.addView(web, LinearLayout.LayoutParams(-1, 0, 1f))
        dialog.setContentView(root)
        dialog.setOnDismissListener {
            if (!closed) {
                closed = true
                transport()?.closeLocalPreview(url)
                web.stopLoading(); web.settings.blockNetworkLoads = true
                root.removeView(web); web.destroy()
            }
        }
        dialog.show()
        dialog.window?.setLayout(-1, -1)
        web.loadUrl(url)
    }
    private fun showError(message: String) { error.text = message; error.visibility = View.VISIBLE; progress.visibility = View.GONE }
    fun close() { dialog.dismiss() }
}
