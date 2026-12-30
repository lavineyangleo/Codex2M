package com.codexbridge.websocks.web

import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.Bundle
import android.view.Gravity
import android.widget.FrameLayout
import com.journeyapps.barcodescanner.CaptureActivity

/** Follow the sensor initially, but allow an explicit rotation without leaving the scanner. */
class PairingCaptureActivity : CaptureActivity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val glass = GlassUi(this)
        fun control(label: String, edge: Int, action: () -> Unit) {
            addContentView(glass.button(label, action = action), FrameLayout.LayoutParams(-2, -2, Gravity.TOP or edge).apply {
                setMargins(glass.dp(16), glass.dp(16), glass.dp(16), 0)
            })
        }
        val landscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        control(if (landscape) "切换竖屏" else "切换横屏", Gravity.START) {
            requestedOrientation = if (landscape) ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                else ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
        control("图片扫码", Gravity.END) {
            setResult(PairingScanner.PICK_INSTEAD)
            finish()
        }
    }
}
