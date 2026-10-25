package com.codexbridge.websocks.web

import android.app.Activity
import android.graphics.Color
import android.view.Gravity
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.codexbridge.websocks.R

object BrandHeader {
    fun view(activity: Activity): LinearLayout {
        fun dp(value: Int) = (value * activity.resources.displayMetrics.density).toInt()
        return LinearLayout(activity).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(ImageView(activity).apply {
                setImageResource(R.drawable.brand_logo_v2); scaleType = ImageView.ScaleType.FIT_CENTER
                importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(dp(40), dp(40)))
            addView(TextView(activity).apply {
                text = "Codex2M"; textSize = 20f; typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL); setTextColor(GlassUi(activity).ink); setPadding(dp(8), 0, 0, 0)
            })
        }
    }
}
