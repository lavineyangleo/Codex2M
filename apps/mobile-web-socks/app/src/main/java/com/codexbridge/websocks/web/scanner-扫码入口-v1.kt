package com.codexbridge.websocks.web

import android.app.Activity
import android.content.Intent
import com.journeyapps.barcodescanner.ScanIntentResult
import com.journeyapps.barcodescanner.ScanOptions

object PairingScanner {
    const val REQUEST_CODE = 103
    fun launch(activity: Activity) {
        val intent = ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE)
            .setPrompt("扫描电脑“连接手机”页的聊天二维码")
            .setBeepEnabled(false).setBarcodeImageEnabled(false).setOrientationLocked(false)
            .createScanIntent(activity)
        activity.startActivityForResult(intent, REQUEST_CODE)
    }
    fun result(resultCode: Int, data: Intent?): String? = ScanIntentResult.parseActivityResult(resultCode, data).contents
}
