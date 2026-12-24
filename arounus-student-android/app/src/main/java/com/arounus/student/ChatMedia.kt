package com.arounus.student

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.media.MediaDataSource
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import kotlin.concurrent.thread

internal class ChatMedia(
    private val activity: Activity,
    private val base: String,
    private val session: () -> String,
    private val status: (String) -> Unit,
    private val role: () -> String = { "student" },
) {
    private val handler = Handler(Looper.getMainLooper())
    private val directory = File(activity.cacheDir, "chat-recordings-${activity.javaClass.simpleName}").apply { mkdirs() }
    private var dialog: AlertDialog? = null
    private var microphone: (() -> Unit)? = null
    private var attachmentPicker: ((Uri) -> Unit)? = null
    private val editor = ChatAttachmentEditor(activity, directory)
    private var foreground = true
    private var sending = false
    private var generation = 0
    private var playingId: String? = null

    init {
        directory.listFiles { _, name -> name.startsWith("voice-") && name.endsWith(".m4a") }
            ?.forEach { it.delete() }
    }

    fun resume() { foreground = true }

    fun expire(id: String) { if (playingId == id) dialog?.dismiss() }

    fun pause() {
        foreground = false
        generation++
        dialog?.dismiss()
    }

    fun record(recipientType: String, recipientId: Int, anonymous: Boolean, sent: () -> Unit) {
        requestMicrophone {
            recordDialog("Disappears 3 hours after the recipient opens it.", 120000) { file ->
                upload(recipientType, recipientId, "voice", "audio/mp4", anonymous, sent, { file.delete() }) { file.inputStream() }
            }
        }
    }

    fun recordClassroom(room: String, peerId: String, sent: (JSONObject) -> Unit) {
        requestMicrophone {
            recordDialog("Class voice notes are available while this classroom is open.", 45000) { file ->
                sending = true
                status("Sending voice note…")
                val noteId = UUID.randomUUID().toString().replace("-", "")
                thread {
                    val result = runCatching {
                        val data = file.inputStream().use { boundedRead(it, 768 * 1024) }
                        exchange("/live/classrooms/${Uri.encode(room)}/voice-notes/$noteId",
                            mime = "audio/mp4", data = data, peer = peerId) {
                            JSONObject(it.inputStream.bufferedReader().use { input -> input.readText() })
                        }
                    }
                    file.delete()
                    activity.runOnUiThread {
                        sending = false
                        result.onSuccess { status(""); sent(it) }.onFailure { status(it.message ?: "Could not send the voice note.") }
                    }
                }
            }
        }
    }

    private fun requestMicrophone(start: () -> Unit) {
        if (sending) return
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) start()
        else {
            microphone = start
            activity.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), MICROPHONE_REQUEST)
        }
    }

    fun permissionResult(requestCode: Int, granted: Boolean) {
        if (requestCode != MICROPHONE_REQUEST) return
        val callback = microphone
        microphone = null
        if (granted) callback?.invoke() else status("Allow microphone access to record a voice note.")
    }

    fun pickVideo(recipientType: String, recipientId: Int, anonymous: Boolean, sent: () -> Unit) {
        pickAttachment("video/*", VIDEO_TYPES.toTypedArray()) { uri ->
            val mime = activity.contentResolver.getType(uri)?.takeIf { it in VIDEO_TYPES }
            showEditor { dismissed ->
                editor.video(uri, mime, { file, type ->
                    if (file == null) {
                        upload(recipientType, recipientId, "video", type, anonymous, sent) {
                            activity.contentResolver.openInputStream(uri) ?: error("This video could not be opened.")
                        }
                    } else {
                        upload(recipientType, recipientId, "video", type, anonymous, sent, { file.delete() }) {
                            file.inputStream()
                        }
                    }
                }, dismissed)
            }
        }
    }

    fun pickPhoto(recipientType: String, recipientId: Int, anonymous: Boolean, sent: () -> Unit) {
        pickAttachment("image/*") { uri ->
            val opening = ++generation
            status("Opening photo…")
            thread {
                val result = runCatching { editor.decodePhoto(uri) }
                activity.runOnUiThread {
                    if (opening != generation || !foreground || activity.isFinishing || activity.isDestroyed) return@runOnUiThread
                    result.onSuccess { bitmap ->
                        status("")
                        showEditor { dismissed ->
                            editor.photo(bitmap, { data ->
                                upload(recipientType, recipientId, "image", "image/jpeg", anonymous, sent) { data.inputStream() }
                            }, dismissed)
                        }
                    }.onFailure { status("This photo could not be opened.") }
                }
            }
        }
    }

    private fun showEditor(create: (() -> Unit) -> AlertDialog) {
        dialog?.dismiss()
        lateinit var prompt: AlertDialog
        prompt = create { if (dialog === prompt) dialog = null }
        dialog = prompt
        prompt.show()
    }

    @Suppress("DEPRECATION")
    private fun pickAttachment(mime: String, accepted: Array<String>? = null, selected: (Uri) -> Unit) {
        if (sending) return
        attachmentPicker = selected
        try {
            activity.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                type = mime
                addCategory(Intent.CATEGORY_OPENABLE)
                if (accepted != null) putExtra(Intent.EXTRA_MIME_TYPES, accepted)
            }, ATTACHMENT_REQUEST)
        } catch (_: android.content.ActivityNotFoundException) {
            attachmentPicker = null
            status("This device does not have a file picker.")
        }
    }

    fun activityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != ATTACHMENT_REQUEST) return
        val callback = attachmentPicker
        attachmentPicker = null
        if (resultCode == Activity.RESULT_OK) data?.data?.let { callback?.invoke(it) }
    }

    @Suppress("DEPRECATION")
    private fun recordDialog(retention: String, maxDuration: Int, deliver: (File) -> Unit) {
        val file = File.createTempFile("voice-", ".m4a", directory)
        var recorder: MediaRecorder? = null
        var recorded = false
        var uploading = false
        val hint = TextView(activity).apply { text = retention }
        val record = Button(activity).apply { text = "Start recording" }
        val panel = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            val pad = (16 * resources.displayMetrics.density).toInt()
            setPadding(pad, pad, pad, 0)
            addView(hint)
            addView(record)
        }
        val prompt = AlertDialog.Builder(activity).setTitle("Voice note").setView(panel)
            .setNegativeButton("Cancel", null).setPositiveButton("Send", null).create()
        dialog = prompt
        fun stopRecording() {
            val active = recorder ?: return
            recorder = null
            recorded = runCatching { active.stop() }.isSuccess && file.length() > 0
            active.release()
            prompt.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = recorded
            hint.text = if (recorded) "Voice note ready to send." else "Record a little longer and try again."
            record.text = "Record again"
        }
        record.setOnClickListener {
            if (recorder != null) { stopRecording(); return@setOnClickListener }
            val active = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(activity) else MediaRecorder()
            try {
                active.setAudioSource(MediaRecorder.AudioSource.MIC)
                active.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                active.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                active.setAudioEncodingBitRate(96000)
                active.setMaxDuration(maxDuration)
                active.setOutputFile(file.absolutePath)
                active.setOnInfoListener { _, what, _ ->
                    if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) stopRecording()
                }
                active.prepare()
                active.start()
                recorder = active
                recorded = false
                record.text = "Stop recording"
                hint.text = "Recording…"
                prompt.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
            } catch (_: Exception) {
                active.release()
                hint.text = "The microphone could not start."
            }
        }
        prompt.setOnDismissListener {
            recorder?.release()
            recorder = null
            if (!uploading) file.delete()
            if (dialog === prompt) dialog = null
        }
        prompt.show()
        prompt.getButton(AlertDialog.BUTTON_POSITIVE).apply {
            isEnabled = false
            setOnClickListener {
                if (!recorded || sending) return@setOnClickListener
                uploading = true
                prompt.dismiss()
                deliver(file)
            }
        }
    }

    private fun upload(
        recipientType: String, recipientId: Int, kind: String, mime: String, anonymous: Boolean, sent: () -> Unit,
        cleanup: () -> Unit = {}, source: () -> InputStream
    ) {
        sending = true
        status("Sending…")
        thread {
            val result = runCatching {
                val bytes = source().use { boundedRead(it, attachmentLimit(kind)) }
                val path = "/${role()}/messages/media?recipient_type=${Uri.encode(recipientType)}&recipient_id=$recipientId&kind=$kind&is_anonymous=$anonymous"
                exchange(path, mime = mime, data = bytes) { Unit }
            }
            cleanup()
            activity.runOnUiThread {
                sending = false
                result.onSuccess { status(""); sent() }
                    .onFailure { status(it.message ?: "Could not send the attachment.") }
            }
        }
    }

    fun play(id: String, kind: String, opened: (Long) -> Unit, unavailable: () -> Unit) {
        dialog?.dismiss()
        val opening = ++generation
        status("Opening…")
        thread {
            val result = runCatching {
                exchange("/${role()}/messages/media/${Uri.encode(id)}/open") { connection ->
                    val remaining = connection.getHeaderField("X-Message-Media-Ttl-Ms")?.toLongOrNull()
                    val expiry = remaining?.let { SystemClock.elapsedRealtime() + it }
                    val bytes = connection.inputStream.use { boundedRead(it, attachmentLimit(kind)) }
                    bytes to expiry
                }
            }
            activity.runOnUiThread {
                if (opening != generation || !foreground || activity.isFinishing || activity.isDestroyed) return@runOnUiThread
                result.onSuccess { (bytes, expiry) ->
                    status("")
                    val remaining = expiry?.minus(SystemClock.elapsedRealtime())
                    if (remaining != null && remaining <= 0) unavailable()
                    else {
                        if (remaining != null) opened(remaining)
                        if (kind == "image") photoDialog(id, bytes, remaining)
                        else playerDialog(id, bytes, kind, remaining)
                    }
                }.onFailure {
                    if (it is MediaUnavailable) unavailable()
                    status(it.message ?: "Could not open the attachment.")
                }
            }
        }
    }

    fun playClassroom(room: String, peerId: String, id: String) {
        if (!id.matches(Regex("[0-9a-f]{32}"))) return
        val opening = ++generation
        thread {
            val result = runCatching {
                exchange("/live/classrooms/${Uri.encode(room)}/voice-notes/$id", method = "GET", peer = peerId) {
                    it.inputStream.use { stream -> boundedRead(stream, 768 * 1024) }
                }
            }
            activity.runOnUiThread {
                if (opening != generation || !foreground || activity.isDestroyed) return@runOnUiThread
                result.onSuccess { playerDialog(id, it, "voice", null) }
                    .onFailure { status(it.message ?: "Could not play the voice note.") }
            }
        }
    }

    private fun photoDialog(id: String, bytes: ByteArray, remaining: Long?) {
        val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        if (bitmap == null) {
            status("This photo could not be opened.")
            return
        }
        val image = ImageView(activity).apply {
            adjustViewBounds = true
            maxHeight = (420 * resources.displayMetrics.density).toInt()
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = "Photo attachment"
            setImageBitmap(bitmap)
        }
        val prompt = AlertDialog.Builder(activity).setTitle("Photo").setView(image)
            .setNegativeButton("Close", null).create()
        dialog = prompt
        playingId = id
        val expire = Runnable { prompt.dismiss() }
        prompt.setOnDismissListener {
            handler.removeCallbacks(expire)
            image.setImageDrawable(null)
            if (dialog === prompt) {
                playingId = null
                dialog = null
            }
        }
        prompt.show()
        if (remaining != null) handler.postDelayed(expire, remaining)
    }

    private fun playerDialog(id: String, bytes: ByteArray, kind: String, remaining: Long?) {
        val video = kind == "video"
        val player = MediaPlayer()
        var released = false
        val toggle = Button(activity).apply { text = "Loading…"; isEnabled = false }
        val panel = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
        val surface = if (video) SurfaceView(activity).also {
            panel.addView(it, LinearLayout.LayoutParams(-1, (260 * activity.resources.displayMetrics.density).toInt()))
        } else null
        panel.addView(toggle)
        val prompt = AlertDialog.Builder(activity).setTitle(if (video) "Video" else "Voice note")
            .setView(panel).setNegativeButton("Close", null).create()
        dialog = prompt
        playingId = id
        val expire = Runnable { prompt.dismiss() }
        prompt.setOnDismissListener {
            handler.removeCallbacks(expire)
            playingId = null
            released = true
            player.release()
            if (dialog === prompt) dialog = null
        }
        player.setOnPreparedListener {
            if (!released) {
                toggle.isEnabled = true
                toggle.text = "Pause"
                it.start()
            }
        }
        player.setOnCompletionListener { toggle.text = "Play again" }
        player.setOnErrorListener { _, _, _ ->
            toggle.isEnabled = false
            toggle.text = "This attachment could not play."
            true
        }
        toggle.setOnClickListener {
            if (player.isPlaying) { player.pause(); toggle.text = "Play" }
            else { player.start(); toggle.text = "Pause" }
        }
        fun prepare(holder: SurfaceHolder?) {
            if (released) return
            runCatching {
                player.setDisplay(holder)
                player.setDataSource(object : MediaDataSource() {
                    override fun getSize(): Long = bytes.size.toLong()
                    override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
                        if (position >= bytes.size) return -1
                        val length = minOf(size, bytes.size - position.toInt())
                        bytes.copyInto(buffer, offset, position.toInt(), position.toInt() + length)
                        return length
                    }
                    override fun close() = Unit
                })
                player.prepareAsync()
            }.onFailure { toggle.text = "This attachment could not play." }
        }
        surface?.holder?.addCallback(object : SurfaceHolder.Callback {
            override fun surfaceCreated(holder: SurfaceHolder) = prepare(holder)
            override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = Unit
            override fun surfaceDestroyed(holder: SurfaceHolder) { if (!released) prompt.dismiss() }
        })
        prompt.show()
        if (!video) prepare(null)
        if (remaining != null) handler.postDelayed(expire, remaining)
    }

    private fun <T> exchange(
        path: String, method: String = "POST", mime: String? = null, data: ByteArray? = null,
        peer: String? = null, done: (HttpURLConnection) -> T,
    ): T {
        val connection = (URL(base + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 15000
            readTimeout = 20000
            useCaches = false
            instanceFollowRedirects = false
            setRequestProperty(if (role() == "lecturer") "X-Lecturer-Token" else "X-Student-Token", session())
            if (peer != null) setRequestProperty("X-Live-Peer-Id", peer)
            if (data != null) {
                doOutput = true
                setRequestProperty("Content-Type", mime)
                setFixedLengthStreamingMode(data.size)
            }
        }
        return try {
            if (data != null) connection.outputStream.use { it.write(data) }
            val code = connection.responseCode
            if (code !in 200..299) {
                val detail = runCatching {
                    connection.errorStream?.bufferedReader()?.use { JSONObject(it.readText()).optString("detail") }
                }.getOrNull().orEmpty()
                if (code == 404 && path.endsWith("/open")) throw MediaUnavailable(detail.ifBlank { "This attachment is unavailable." })
                error(detail.ifBlank { "Could not load chat media ($code)." })
            }
            done(connection)
        } finally { connection.disconnect() }
    }

    private fun boundedRead(input: InputStream, limit: Int): ByteArray {
        val data = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        while (true) {
            val count = input.read(buffer)
            if (count == -1) return data.toByteArray()
            if (data.size() + count > limit) error("This attachment exceeds the allowed size.")
            data.write(buffer, 0, count)
        }
    }

    private fun attachmentLimit(kind: String): Int = when (kind) {
        "voice" -> 4
        "image" -> 8
        else -> 16
    } * 1024 * 1024

    private class MediaUnavailable(message: String) : Exception(message)

    private companion object {
        const val MICROPHONE_REQUEST = 42
        const val ATTACHMENT_REQUEST = 43
        val VIDEO_TYPES = setOf("video/mp4", "video/quicktime", "video/webm")
    }
}
