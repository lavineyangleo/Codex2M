package com.codexbridge.websocks.web

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.provider.MediaStore
import com.journeyapps.barcodescanner.ScanIntentResult
import com.journeyapps.barcodescanner.ScanOptions

object PairingScanner {
    const val REQUEST_CODE = 103
    const val IMAGE_REQUEST = 270
    const val PICK_INSTEAD = Activity.RESULT_FIRST_USER
    fun launch(activity: Activity) {
        val intent = ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE)
            .setCaptureActivity(PairingCaptureActivity::class.java)
            .setPrompt("扫描电脑“连接手机”页的聊天二维码")
            .setBeepEnabled(false).setBarcodeImageEnabled(false).setOrientationLocked(false)
            .createScanIntent(activity)
        activity.startActivityForResult(intent, REQUEST_CODE)
    }
    fun pick(activity: Activity) {
        if (Build.VERSION.SDK_INT >= 33) {
            try {
                activity.startActivityForResult(Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*"), IMAGE_REQUEST)
                return
            } catch (_: android.content.ActivityNotFoundException) { /* Use the document picker below. */ }
        }
        activity.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }, IMAGE_REQUEST)
    }
    fun result(resultCode: Int, data: Intent?): String? = ScanIntentResult.parseActivityResult(resultCode, data).contents
}
