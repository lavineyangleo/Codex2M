package com.codexbridge.websocks.web

import android.app.Activity
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Shared native palette: matches the web workbench, with no network or JS bridge. */
class GlassUi(private val activity: Activity) {
    val dark = activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    val ink = Color.parseColor(if (dark) "#EEF2F6" else "#23313C")
    val muted = Color.parseColor(if (dark) "#B3BEC9" else "#5D6D7D")
    val canvas = Color.parseColor(if (dark) "#141C25" else "#F5F8FA")
    fun dp(n: Int) = (n * activity.resources.displayMetrics.density).toInt()
    fun surface(radius: Int = 22) = GradientDrawable(GradientDrawable.Orientation.TL_BR,
        if (dark) intArrayOf(0xEF303E4B.toInt(), 0xDD222D38.toInt()) else intArrayOf(0xFAFFFFFF.toInt(), 0xDDECF2F7.toInt())).apply {
        cornerRadius = dp(radius).toFloat(); setStroke(dp(1), if (dark) 0x30FFFFFF else 0xFFFFFFFF.toInt())
    }
    fun background() = GradientDrawable(GradientDrawable.Orientation.TL_BR,
        if (dark) intArrayOf(canvas, Color.parseColor("#202D3A"), canvas) else intArrayOf(canvas, Color.parseColor("#EAF2F7"), Color.WHITE))
    fun button(label: String, primary: Boolean = false, action: () -> Unit) = Button(activity).apply {
        text = label; isAllCaps = false; textSize = 15f; typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        setTextColor(if (primary) { if (dark) canvas else Color.WHITE } else ink)
        val shape = if (primary) GradientDrawable().apply { setColor(ink); cornerRadius = dp(22).toFloat() } else surface()
        background = RippleDrawable(ColorStateList.valueOf(if (primary) 0x30FFFFFF else 0x188090A0), shape, null)
        backgroundTintList = null; stateListAnimator = null; elevation = dp(if (primary) 3 else 2).toFloat()
        minHeight = dp(52); minimumHeight = dp(52); setPadding(dp(18), dp(12), dp(18), dp(12))
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12); bottomMargin = dp(2) }
        setOnClickListener { action() }
    }
    fun text(label: String, size: Float = 14f, secondary: Boolean = false) = TextView(activity).apply {
        text = label; textSize = size; setTextColor(if (secondary) muted else ink)
        setLineSpacing(dp(3).toFloat(), 1.05f); setPadding(0, dp(6), 0, dp(6))
    }
    @Suppress("DEPRECATION")
    fun systemBars() {
        activity.window.statusBarColor = canvas; activity.window.navigationBarColor = canvas
        activity.window.decorView.systemUiVisibility = if (dark) 0 else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
    }
}
