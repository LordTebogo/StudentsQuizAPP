package com.arounus.student

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.media.ExifInterface
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.VideoView
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Locale
import java.util.UUID
import kotlin.concurrent.thread

internal class ChatAttachmentEditor(private val activity: Activity, private val directory: File) {
    private val handler = Handler(Looper.getMainLooper())
    private fun dp(value: Int) = (value * activity.resources.displayMetrics.density).toInt()
    private fun label(text: String) = TextView(activity).apply { this.text = text }
    private fun section() = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(18), 0, dp(18), dp(10))
    }

    private fun dialog(title: String, panel: LinearLayout) = AlertDialog.Builder(activity)
        .setTitle(title)
        .setView(ScrollView(activity).apply { addView(panel) })
        .setNegativeButton("Cancel", null)
        .setPositiveButton("Send", null)
        .create()

    fun video(uri: Uri, originalMime: String?, ready: (File?, String) -> Unit, dismissed: () -> Unit): AlertDialog {
        val video = VideoView(activity)
        val play = Button(activity).apply { text = "Play selection"; isEnabled = false }
        val mute = CheckBox(activity).apply { text = "Mute sound" }
        val start = SeekBar(activity).apply { contentDescription = "Trim start"; isEnabled = false }
        val end = SeekBar(activity).apply { contentDescription = "Trim end"; isEnabled = false }
        val startTime = label("Start")
        val endTime = label("End")
        val status = label("Loading preview…")
        val panel = section().apply {
            addView(video, LinearLayout.LayoutParams(-1, dp(190)))
            addView(play)
            addView(startTime)
            addView(start)
            addView(endTime)
            addView(end)
            addView(mute)
            addView(label("Disappears 3 hours after the recipient opens it."))
            addView(status)
        }
        val prompt = dialog("Edit video", panel)
        var preview: MediaPlayer? = null
        var transformer: Transformer? = null
        var output: File? = null
        var duration = 0
        var minClip = 250
        var open = true
        var exporting = false
        val controls = listOf(play, mute, start, end)

        fun time(milliseconds: Int): String =
            String.format(Locale.ROOT, "%d:%04.1f", milliseconds / 60000, milliseconds % 60000 / 1000f)

        fun updateRange() {
            startTime.text = "Start " + time(start.progress)
            endTime.text = "End " + time(end.progress)
            start.contentDescription = startTime.text
            end.contentDescription = endTime.text
        }

        val watchPlayback = object : Runnable {
            override fun run() {
                if (!open || !video.isPlaying) return
                if (video.currentPosition >= end.progress) {
                    video.pause()
                    video.seekTo(start.progress)
                    play.text = "Play selection"
                } else handler.postDelayed(this, 40)
            }
        }

        fun listen(slider: SeekBar, adjust: () -> Unit) {
            slider.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onStartTrackingTouch(bar: SeekBar) = Unit
                override fun onStopTrackingTouch(bar: SeekBar) = Unit
                override fun onProgressChanged(bar: SeekBar, progress: Int, fromUser: Boolean) {
                    if (!fromUser || duration <= 0 || exporting) return
                    video.pause()
                    handler.removeCallbacks(watchPlayback)
                    adjust()
                    updateRange()
                    video.seekTo(if (bar === start) start.progress else (end.progress - 80).coerceAtLeast(start.progress))
                    play.text = "Play selection"
                }
            })
        }
        listen(start) { start.progress = start.progress.coerceAtMost(end.progress - minClip) }
        listen(end) { end.progress = end.progress.coerceAtLeast(start.progress + minClip) }
        mute.setOnCheckedChangeListener { _, checked ->
            val volume = if (checked) 0f else 1f
            preview?.setVolume(volume, volume)
            play.text = if (video.isPlaying) "Pause" else "Play selection"
        }
        play.setOnClickListener {
            handler.removeCallbacks(watchPlayback)
            if (video.isPlaying) {
                video.pause()
                play.text = "Play selection"
            } else {
                video.seekTo(start.progress)
                video.start()
                play.text = "Pause"
                handler.postDelayed(watchPlayback, 100)
            }
        }
        video.setOnPreparedListener { player ->
            if (!open) return@setOnPreparedListener
            preview = player
            duration = player.duration
            if (duration <= 0) {
                status.text = "This video does not have a readable duration."
                return@setOnPreparedListener
            }
            val volume = if (mute.isChecked) 0f else 1f
            player.setVolume(volume, volume)
            minClip = minOf(250, duration)
            start.max = duration
            end.max = duration
            start.progress = 0
            end.progress = duration
            updateRange()
            controls.forEach { it.isEnabled = true }
            prompt.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = true
            video.seekTo(1.coerceAtMost(duration))
            status.text = ""
        }
        video.setOnCompletionListener { play.text = "Play selection" }
        video.setOnErrorListener { _, _, _ ->
            if (open && !exporting) {
                status.text = "This device could not preview the video."
                controls.forEach { it.isEnabled = false }
                prompt.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
            }
            true
        }
        prompt.setOnDismissListener {
            open = false
            handler.removeCallbacks(watchPlayback)
            video.stopPlayback()
            preview = null
            transformer?.cancel()
            output?.delete()
            dismissed()
        }
        prompt.setOnShowListener {
            val send = prompt.getButton(AlertDialog.BUTTON_POSITIVE)
            send.isEnabled = false
            send.setOnClickListener {
                if (duration <= 0 || exporting) return@setOnClickListener
                video.pause()
                if (originalMime != null && start.progress == 0 && end.progress == duration && !mute.isChecked) {
                    prompt.dismiss()
                    ready(null, originalMime)
                    return@setOnClickListener
                }
                val file = File(directory, "video-" + UUID.randomUUID() + ".mp4")
                output = file
                exporting = true
                controls.forEach { it.isEnabled = false }
                send.isEnabled = false
                status.text = "Preparing edited video…"
                fun failed(message: String) {
                    output?.delete()
                    output = null
                    transformer = null
                    exporting = false
                    if (!open) return
                    status.text = message
                    controls.forEach { it.isEnabled = true }
                    send.isEnabled = true
                }
                val clip = MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionMs(start.progress.toLong())
                    .setEndPositionMs(end.progress.toLong())
                    .build()
                val item = EditedMediaItem.Builder(MediaItem.Builder().setUri(uri).setClippingConfiguration(clip).build())
                    .setRemoveAudio(mute.isChecked)
                    .build()
                runCatching {
                    transformer = Transformer.Builder(activity)
                        .setVideoMimeType(MimeTypes.VIDEO_H264)
                        .setAudioMimeType(MimeTypes.AUDIO_AAC)
                        .addListener(object : Transformer.Listener {
                            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                                if (!open) return
                                if (file.length() !in 1L..(16L * 1024L * 1024L)) {
                                    failed("Choose a shorter selection. Videos can be up to 16 MB.")
                                    return
                                }
                                transformer = null
                                output = null
                                prompt.dismiss()
                                ready(file, "video/mp4")
                            }

                            override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                                failed("Could not edit this video. Try another clip.")
                            }
                        })
                        .build()
                    checkNotNull(transformer).start(item, file.absolutePath)
                }.onFailure { failed("Could not edit this video. Try another clip.") }
            }
            video.setVideoURI(uri)
        }
        return prompt
    }

    fun decodePhoto(uri: Uri): Bitmap {
        val resolver = activity.contentResolver
        if (Build.VERSION.SDK_INT >= 28) {
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
                val scale = minOf(1f, 1600f / maxOf(info.size.width, info.size.height))
                decoder.setTargetSize((scale * info.size.width).toInt().coerceAtLeast(1),
                    (scale * info.size.height).toInt().coerceAtLeast(1))
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            }
        }

        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        require(bounds.outWidth > 0 && bounds.outHeight > 0) { "This photo could not be read." }
        val options = BitmapFactory.Options()
        while (maxOf(bounds.outWidth, bounds.outHeight) / options.inSampleSize.coerceAtLeast(1) > 1600) {
            options.inSampleSize = options.inSampleSize.coerceAtLeast(1) * 2
        }
        val bitmap = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
            ?: error("This photo could not be read.")
        val orientation = runCatching {
            resolver.openInputStream(uri)?.use {
                ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
            }
        }.getOrNull()
        val matrix = Matrix()
        when (orientation) {
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.setScale(-1f, 1f)
            ExifInterface.ORIENTATION_ROTATE_180 -> matrix.setRotate(180f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.setScale(1f, -1f)
            ExifInterface.ORIENTATION_TRANSPOSE -> { matrix.setScale(-1f, 1f); matrix.postRotate(270f) }
            ExifInterface.ORIENTATION_ROTATE_90 -> matrix.setRotate(90f)
            ExifInterface.ORIENTATION_TRANSVERSE -> { matrix.setScale(-1f, 1f); matrix.postRotate(90f) }
            ExifInterface.ORIENTATION_ROTATE_270 -> matrix.setRotate(270f)
        }
        return if (matrix.isIdentity) bitmap else Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
    }

    fun photo(original: Bitmap, ready: (ByteArray) -> Unit, dismissed: () -> Unit): AlertDialog {
        var bitmap = original
        var quarterTurns = 0
        val margins = IntArray(4)
        val names = listOf("Left", "Top", "Right", "Bottom")
        val fields = names.map { side -> SeekBar(activity).apply { max = 90; contentDescription = "Crop " + side } }
        val captions = names.map { label(it + " 0%") }
        val status = label("")
        val rotate = Button(activity).apply { text = "Rotate 90°" }
        val reset = Button(activity).apply { text = "Reset" }
        val paint = Paint(Paint.FILTER_BITMAP_FLAG)
        fun crop(): Rect {
            val left = (bitmap.width * margins[0] / 100).coerceAtMost(bitmap.width - 1)
            val top = (bitmap.height * margins[1] / 100).coerceAtMost(bitmap.height - 1)
            val right = (bitmap.width - bitmap.width * margins[2] / 100).coerceAtLeast(left + 1)
            val bottom = (bitmap.height - bitmap.height * margins[3] / 100).coerceAtLeast(top + 1)
            return Rect(left, top, right, bottom)
        }
        val preview = object : View(activity) {
            override fun onDraw(canvas: Canvas) {
                super.onDraw(canvas)
                val source = crop()
                val scale = minOf(width.toFloat() / source.width(), height.toFloat() / source.height())
                val left = (width - source.width() * scale) / 2f
                val top = (height - source.height() * scale) / 2f
                canvas.drawColor(Color.WHITE)
                canvas.drawBitmap(bitmap, source, RectF(left, top, width - left, height - top), paint)
            }
        }.apply { contentDescription = "Photo preview with edits applied" }

        fun update() {
            fields.forEachIndexed { index, bar ->
                bar.progress = margins[index]
                captions[index].text = names[index] + " " + margins[index] + "%"
                bar.contentDescription = "Crop " + captions[index].text
            }
            preview.invalidate()
        }
        fields.forEachIndexed { index, bar ->
            bar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onStartTrackingTouch(bar: SeekBar) = Unit
                override fun onStopTrackingTouch(bar: SeekBar) = Unit
                override fun onProgressChanged(bar: SeekBar, progress: Int, fromUser: Boolean) {
                    if (!fromUser) return
                    margins[index] = minOf(progress, 90 - margins[(index + 2) % 4])
                    update()
                }
            })
        }
        rotate.setOnClickListener {
            quarterTurns = (quarterTurns + 1) % 4
            bitmap = if (quarterTurns == 0) original else Bitmap.createBitmap(original, 0, 0, original.width,
                original.height, Matrix().apply { setRotate(90f * quarterTurns) }, true)
            val bottom = margins[3]
            for (index in 3 downTo 1) margins[index] = margins[index - 1]
            margins[0] = bottom
            update()
        }
        reset.setOnClickListener {
            bitmap = original
            quarterTurns = 0
            margins.fill(0)
            update()
        }
        val panel = section().apply {
            addView(preview, LinearLayout.LayoutParams(-1, dp(165)))
            addView(LinearLayout(activity).apply {
                addView(rotate, LinearLayout.LayoutParams(0, -2, 1f))
                addView(reset, LinearLayout.LayoutParams(0, -2, 1f))
            })
            fields.forEachIndexed { index, field -> addView(captions[index]); addView(field) }
            addView(label("Disappears 3 hours after the recipient opens it."))
            addView(status)
        }
        val prompt = dialog("Edit photo", panel)
        var open = true
        prompt.setOnDismissListener { open = false; dismissed() }
        prompt.setOnShowListener {
            val send = prompt.getButton(AlertDialog.BUTTON_POSITIVE)
            send.setOnClickListener {
                val source = crop()
                val selected = bitmap
                val controls = fields + listOf(rotate, reset, send)
                controls.forEach { it.isEnabled = false }
                status.text = "Preparing photo…"
                thread {
                    val result = runCatching {
                        val flattened = Bitmap.createBitmap(source.width(), source.height(), Bitmap.Config.ARGB_8888)
                        try {
                            Canvas(flattened).apply {
                                drawColor(Color.WHITE)
                                drawBitmap(selected, source, Rect(0, 0, flattened.width, flattened.height), paint)
                            }
                            ByteArrayOutputStream().use {
                                check(flattened.compress(Bitmap.CompressFormat.JPEG, 88, it))
                                it.toByteArray()
                            }
                        } finally { flattened.recycle() }
                    }
                    activity.runOnUiThread {
                        if (!open) return@runOnUiThread
                        result.onSuccess {
                            prompt.dismiss()
                            ready(it)
                        }.onFailure {
                            status.text = "Could not prepare this photo."
                            controls.forEach { it.isEnabled = true }
                        }
                    }
                }
            }
        }
        return prompt
    }
}
