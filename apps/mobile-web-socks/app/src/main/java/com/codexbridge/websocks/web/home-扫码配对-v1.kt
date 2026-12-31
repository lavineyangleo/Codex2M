package com.codexbridge.websocks.web

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Color
import android.text.InputType
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import com.codexbridge.websocks.core.PairingLinks
import com.codexbridge.websocks.core.TunnelProfile

class PairingHome(
    private val activity: Activity,
    private val profiles: List<TunnelProfile>,
    private val selectedId: String?,
    private val defaultUrl: String,
    private val selected: (String?) -> Unit,
    private val scan: () -> Unit,
    private val imageScan: () -> Unit,
    private val pair: (String, String) -> Unit,
    private val open: () -> Unit,
    private val settings: () -> Unit,
    private val update: () -> Unit
) {
    private val glass = GlassUi(activity)
    private fun dp(n: Int) = glass.dp(n)
    private fun text(value: String, size: Float) = glass.text(value, size, size <= 14f)
    fun show() {
        glass.systemBars()
        val content = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(24), dp(28), dp(24), dp(24))
        }
        activity.setContentView(ScrollView(activity).apply { isFillViewport = true; background = glass.background(); addView(content) })
        content.addView(BrandHeader.view(activity))
        content.addView(text("让工作，随你继续。", 28f).apply { setPadding(0, dp(36), 0, dp(10)); typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL) })
        content.addView(text("连接你的电脑，在手机上继续 Codex 对话。", 14f))
        var current = profiles.find { it.id == selectedId }
        val card = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL; background = glass.surface(); setPadding(dp(16), dp(12), dp(16), dp(14))
            elevation = dp(2).toFloat(); layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(24); bottomMargin = dp(12) }
        }
        val status = text("", 12f)
        val selector = glass.button("选择电脑") {}
        fun updateStatus() {
            selector.text = current?.name ?: "选择已保存的电脑"
            status.text = if (current == null) "首次连接，扫描电脑二维码即可。" else
                "${runCatching { java.net.URI(current!!.webUrl).host }.getOrDefault("")} · ${if (current!!.direct) "直连" else "SOCKS5"}"
        }
        if (profiles.isNotEmpty()) {
            card.addView(text("你的电脑", 12f))
            selector.setOnClickListener {
                AlertDialog.Builder(activity).setTitle("选择电脑").setSingleChoiceItems(profiles.map { it.name }.toTypedArray(), profiles.indexOfFirst { it.id == current?.id }) { dialog, position ->
                    current = profiles[position]; selected(current?.id); updateStatus(); dialog.dismiss()
                }.setNegativeButton("取消", null).show()
            }
            card.addView(selector)
        }
        updateStatus(); card.addView(status); content.addView(card)
        val scanners = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL }
        scanners.addView(glass.button("相机扫码", true, scan),
            LinearLayout.LayoutParams(0, -1, 1f).apply { marginEnd = dp(5) })
        scanners.addView(glass.button("图片扫码", action = imageScan),
            LinearLayout.LayoutParams(0, -1, 1f).apply { marginStart = dp(5) })
        content.addView(scanners, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12); bottomMargin = dp(2) })
        content.addView(glass.button("输入配对码") { codeDialog(current?.webUrl ?: defaultUrl) })
        if (profiles.isNotEmpty()) content.addView(glass.button("继续聊天", action = open))
        content.addView(text("在电脑端打开「连接手机」，即可生成二维码或设置配对码。", 12f).apply { setPadding(dp(4), dp(20), dp(4), dp(20)) })
        val tools = LinearLayout(activity).apply { gravity = android.view.Gravity.CENTER_VERTICAL }
        tools.addView(glass.button("连接设置", action = settings), LinearLayout.LayoutParams(0, -2, 1f).apply { rightMargin = dp(8) })
        tools.addView(glass.button("检查更新", action = update), LinearLayout.LayoutParams(0, -2, 1f).apply { leftMargin = dp(8) })
        content.addView(tools)
        content.addView(text("Codex2M v${com.codexbridge.websocks.BuildConfig.PRODUCT_VERSION} · lavineyangleo", 12f).apply { gravity = android.view.Gravity.CENTER; setPadding(0, dp(28), 0, 0) })
    }
    private fun codeDialog(webUrl: String) {
        val panel = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(22), dp(8), dp(22), 0) }
        val known = runCatching { PairingLinks.origin(webUrl) }.getOrNull()
        val address = if (known == null) EditText(activity).apply {
            hint = "首次填写电脑地址，或返回扫码自动识别"; setSingleLine(true)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            isSaveEnabled = false; panel.addView(this)
        } else null
        if (known != null) panel.addView(text("连接到 $known", 13f))
        val code = EditText(activity).apply {
            hint = "输入 6 位数字配对码"; setSingleLine(true); isSaveEnabled = false
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        }
        panel.addView(code)
        panel.addView(text("扫码或输入电脑显示的 6 位数字，也可在电脑上自定义。", 12f))
        val dialog = AlertDialog.Builder(activity).setTitle("输入配对码").setView(panel)
            .setPositiveButton("连接", null).setNegativeButton("取消", null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                try {
                    val origin = PairingLinks.origin(known ?: address!!.text.toString())
                    com.codexbridge.websocks.core.PairingCredential.code(code.text.toString())
                    val value = code.text.toString(); code.setText(""); dialog.dismiss(); pair(origin, value)
                } catch (e: Exception) { code.error = e.message }
            }
        }
        dialog.show()
    }
}
