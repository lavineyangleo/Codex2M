package com.codexbridge.websocks.web

import android.app.Activity
import android.app.Dialog
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.ViewGroup
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.codexbridge.websocks.infra.LoopbackForwarder
import com.codexbridge.websocks.services.TunnelHttp
import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import java.util.concurrent.Executors

/** Private temporary cache, authenticated tunnel only; never opens a save picker. */
class PdfPreview(private val activity: Activity) : AutoCloseable {
    private val dialog = Dialog(activity, android.R.style.Theme_Material_Light_NoActionBar)
    private val worker = Executors.newSingleThreadExecutor()
    private val lock = Any()
    @Volatile private var closed = false
    @Volatile private var connection: HttpURLConnection? = null
    private var renderer: PdfRenderer? = null
    private var descriptor: ParcelFileDescriptor? = null
    private var cached: File? = null
    private var bitmap: Bitmap? = null
    private var page = 0
    private val status = TextView(activity)
    private val image = ZoomPage(activity)
    private val previous = Button(activity).apply { text = "上一页"; isEnabled = false }
    private val next = Button(activity).apply { text = "下一页"; isEnabled = false }

    fun show(proxy: LoopbackForwarder, url: String, cookie: String?, agent: String?) {
        val root = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.rgb(246,248,250)) }
        val toolbar = LinearLayout(activity)
        status.text = "正在加载 PDF…"
        status.setPadding(20,16,8,16)
        toolbar.addView(status, LinearLayout.LayoutParams(0,-2,1f))
        toolbar.addView(Button(activity).apply { text="关闭"; setOnClickListener { close() } })
        root.addView(toolbar)
        root.addView(image, LinearLayout.LayoutParams(-1,0,1f))
        val navigation=LinearLayout(activity)
        navigation.addView(previous,LinearLayout.LayoutParams(0,-2,1f))
        navigation.addView(next,LinearLayout.LayoutParams(0,-2,1f))
        root.addView(navigation)
        previous.setOnClickListener { render(page-1) }
        next.setOnClickListener { render(page+1) }
        dialog.setContentView(root)
        dialog.setOnDismissListener { close() }
        dialog.show()
        dialog.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT)
        worker.execute {
            try {
                val file=File.createTempFile("pdf-preview-", ".pdf", activity.cacheDir)
                synchronized(lock) { if(closed) { file.delete(); return@execute }; cached=file }
                var current=url
                for (redirect in 0..4) {
                    check(!closed)
                    val request=TunnelHttp.open(proxy,current,cookie,agent); connection=request
                    try {
                        val code=request.responseCode
                        if(code in listOf(301,302,303,307,308)) {
                            require(redirect<4) { "PDF 跳转次数过多" }
                            current=URI(current).resolve(request.getHeaderField("Location") ?: error("跳转地址缺失")).toString()
                            require(proxy.profile.allows(URI(current))) { "PDF 跳转超出当前电脑" }
                            continue
                        }
                        require(code==200) { "PDF 加载失败（HTTP $code）" }
                        require(request.contentLengthLong<=64L*1024*1024) { "PDF 超过64MB，请使用下载功能" }
                        request.inputStream.use { input -> file.outputStream().use { output ->
                            val buffer=ByteArray(32768); var total=0L
                            while(!closed) {
                                val count=input.read(buffer); if(count<0) break
                                total+=count; require(total<=64L*1024*1024) { "PDF 超过64MB，请使用下载功能" }
                                output.write(buffer,0,count)
                            }
                        } }
                        break
                    } finally { request.disconnect(); connection=null }
                }
                synchronized(lock) {
                    if(closed) return@execute
                    descriptor=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY)
                    renderer=PdfRenderer(descriptor!!)
                }
                activity.runOnUiThread { if(!closed) render(0) }
            } catch(error: Exception) {
                activity.runOnUiThread { if(!closed) status.text=error.message ?: "PDF 无法预览" }
            } finally {
                // A response can finish after dismissal; remove a cache recreated during that race.
                if(closed) synchronized(lock) { cached?.delete() }
            }
        }
    }
    private fun render(index: Int) {
        if(closed) return
        previous.isEnabled=false; next.isEnabled=false; status.text="正在加载第 ${index+1} 页…"
        worker.execute {
            try {
                val result=synchronized(lock) {
                    if(closed) return@execute
                    val pdf=renderer ?: return@execute
                    pdf.openPage(index).use { sheet ->
                        val scale=minOf(1800f/sheet.width,2400f/sheet.height)
                        val picture=Bitmap.createBitmap((sheet.width*scale).toInt().coerceAtLeast(1),(sheet.height*scale).toInt().coerceAtLeast(1),Bitmap.Config.ARGB_8888)
                        picture.eraseColor(Color.WHITE)
                        sheet.render(picture,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        picture to pdf.pageCount
                    }
                }
                activity.runOnUiThread {
                    if(closed) { result.first.recycle(); return@runOnUiThread }
                    val old=bitmap; bitmap=result.first; page=index; image.show(result.first); old?.recycle()
                    status.text="${index+1} / ${result.second} · 双指缩放"
                    previous.isEnabled=index>0; next.isEnabled=index+1<result.second
                }
            } catch(error:Exception) { activity.runOnUiThread { if(!closed) status.text=error.message ?: "页面加载失败" } }
        }
    }
    override fun close() {
        if(closed) return
        closed=true; connection?.disconnect(); dialog.dismiss(); worker.shutdownNow()
        synchronized(lock) { renderer?.close(); renderer=null; descriptor?.close(); descriptor=null; cached?.delete() }
        image.setImageDrawable(null); bitmap?.recycle(); bitmap=null
    }
    private class ZoomPage(activity:Activity):ImageView(activity) {
        private val transform=Matrix()
        private var zoom=1f; private var x=0f; private var y=0f
        private val detector=ScaleGestureDetector(activity,object:ScaleGestureDetector.SimpleOnScaleGestureListener(){
            override fun onScale(d:ScaleGestureDetector):Boolean {
                val next=(zoom*d.scaleFactor).coerceIn(1f,5f); val factor=next/zoom; zoom=next
                transform.postScale(factor,factor,d.focusX,d.focusY); imageMatrix=transform; return true
            }
        })
        init { scaleType=ScaleType.MATRIX; contentDescription="PDF页面，可双指缩放和拖动" }
        fun show(value:Bitmap) { setImageBitmap(value); post { fit() } }
        private fun fit() { val d=drawable ?: return; zoom=1f; transform.reset(); val fit=minOf(width.toFloat()/d.intrinsicWidth,height.toFloat()/d.intrinsicHeight); transform.setScale(fit,fit); transform.postTranslate((width-d.intrinsicWidth*fit)/2,(height-d.intrinsicHeight*fit)/2); imageMatrix=transform }
        override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int) { super.onSizeChanged(w,h,oldw,oldh); fit() }
        override fun onTouchEvent(event:MotionEvent):Boolean {
            detector.onTouchEvent(event)
            if(event.actionMasked==MotionEvent.ACTION_MOVE && event.pointerCount==1 && !detector.isInProgress && zoom>1f) { transform.postTranslate(event.x-x,event.y-y); imageMatrix=transform }
            x=event.x;y=event.y
            if(event.actionMasked==MotionEvent.ACTION_UP) performClick()
            return true
        }
        override fun performClick():Boolean { super.performClick(); return true }
    }
}
