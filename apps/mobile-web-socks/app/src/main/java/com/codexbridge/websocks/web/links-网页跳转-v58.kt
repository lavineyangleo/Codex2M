package com.codexbridge.websocks.web

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.webkit.WebView
import android.widget.Toast
import com.codexbridge.websocks.core.TunnelProfile
import com.codexbridge.websocks.core.LocalWebTarget
import java.net.URI

/** Route navigation without broadening the authenticated workspace's proxy scope. */
object WorkspaceLinks {
    fun open(activity: Activity, workspace: WebView, profile: TunnelProfile, url: String, userGesture: Boolean, localPreview: ((String) -> Unit)? = null): Boolean {
        val uri = runCatching { URI(url) }.getOrNull() ?: return true
        if (profile.allows(uri)) return false
        if (LocalWebTarget.accepts(uri)) {
            if (userGesture) localPreview?.invoke(url)
            return true
        }
        if (uri.scheme.equals("codex", true) && uri.host.equals("threads", true)) {
            val id = uri.path.orEmpty().trim('/')
            if (Regex("[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}").matches(id)) {
                workspace.loadUrl(URI(profile.webUrl).resolve("/sessions/codex/$id").toString())
            } else Toast.makeText(activity, "聊天链接格式不正确", Toast.LENGTH_SHORT).show()
            return true
        }
        if (userGesture && uri.scheme?.lowercase() in listOf("http", "https") && !uri.host.isNullOrBlank() && uri.userInfo == null) {
            try {
                activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE))
            } catch (_: android.content.ActivityNotFoundException) {
                Toast.makeText(activity, "未找到可用浏览器，请安装或启用手机浏览器", Toast.LENGTH_LONG).show()
            }
        } else if (userGesture) Toast.makeText(activity, "暂不支持此类链接", Toast.LENGTH_SHORT).show()
        return true
    }
}
