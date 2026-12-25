package com.arounus.student

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.widget.ImageView
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import io.livekit.android.LiveKit
import io.livekit.android.events.RoomEvent
import io.livekit.android.events.collect
import io.livekit.android.renderer.SurfaceViewRenderer
import io.livekit.android.room.Room
import io.livekit.android.room.track.Track
import io.livekit.android.room.track.VideoTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.UUID
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale

class ClassroomActivity : Activity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val background = Color.WHITE
    private val ink = Color.rgb(22, 34, 57)
    private val accent = Color.rgb(8, 124, 113)
    private val panel = Color.WHITE
    private val outline = Color.rgb(224, 232, 241)
    private lateinit var root: LinearLayout
    private lateinit var notice: TextView
    private lateinit var code: EditText
    private lateinit var videos: LinearLayout
    private lateinit var chat: LinearLayout
    private lateinit var chatInput: EditText
    private lateinit var micButton: Button
    private lateinit var cameraButton: Button
    private var room: Room? = null
    private val handler = Handler(Looper.getMainLooper())
    private val voice by lazy {
        ChatMedia(this, "https://arounus.com", {
            getSharedPreferences("student", MODE_PRIVATE).getString("token", "").orEmpty()
        }, ::status)
    }
    private val signals = ClassroomSignal(handler, ::handleSignal)
    private var classroomCode = ""
    private var peerId = ""
    private var reconnectUntil = 0L
    private var currentDeck = ""
    private var slideVersion = 0
    private lateinit var slides: LinearLayout
    private lateinit var reconnect: TextView
    private val receivedEvents = linkedSetOf<String>()
    private val graceClock = object : Runnable {
        override fun run() {
            if (!::reconnect.isInitialized || reconnectUntil == 0L) return
            val seconds = ((reconnectUntil - SystemClock.elapsedRealtime() + 999) / 1000).coerceAtLeast(0)
            reconnect.text = if (seconds > 0) "Tutor reconnecting · ${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"
                else "Waiting for the tutor to reconnect…"
            if (seconds > 0) handler.postDelayed(this, 250)
        }
    }
    private var connecting = false
    private var microphoneOn = false
    private var cameraOn = false
    private var handRaised = false
    private val videoViews = mutableMapOf<VideoTrack, SurfaceViewRenderer>()

    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()
    private fun label(value: String, size: Float = 16f): TextView = TextView(this).apply {
        text = value; textSize = size; setTextColor(if (size >= 23f) accent else ink)
        if (size >= 23f) setTypeface(null, android.graphics.Typeface.BOLD)
        setPadding(dp(4), dp(8), dp(4), dp(8))
    }
    private fun button(value: String, onClick: () -> Unit) = Button(this).apply {
        text = value; textSize = 14f; isAllCaps = false; setTypeface(null, android.graphics.Typeface.BOLD)
        setTextColor(if (value.contains("Leave", true)) Color.WHITE else Color.rgb(8, 28, 38))
        minHeight = dp(50); backgroundTintList = null; stateListAnimator = null
        background = if (value.contains("Leave", true)) GradientDrawable().apply {
            setColor(Color.rgb(196, 69, 99)); cornerRadius = dp(16).toFloat()
        } else GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(accent, Color.rgb(143, 248, 193))).apply {
            cornerRadius = dp(16).toFloat()
        }
        setOnClickListener { onClick() }
    }
    private fun row(): LinearLayout = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
    private fun field(hint: String) = EditText(this).apply {
        this.hint = hint; setSingleLine(true); minHeight = dp(54); setPadding(dp(16), dp(12), dp(16), dp(12))
        setTextColor(ink); setHintTextColor(Color.rgb(169, 181, 205))
        background = GradientDrawable().apply { setColor(panel); cornerRadius = dp(17).toFloat(); setStroke(dp(1), outline) }
    }
    private fun status(value: String) { notice.text = value }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = background; window.navigationBarColor = background
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(18), dp(14), dp(18), dp(18))
            background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.WHITE, Color.rgb(247, 249, 253), Color.WHITE))
        }
        setContentView(root)
        applyLearnerInsets(window, root)
        showJoin()
    }

    private fun showJoin() {
        root.removeAllViews()
        root.addView(button("← Back") { finish() })
        root.addView(label("Live classroom", 27f))
        root.addView(label("Enter the room code your tutor shared. Classroom audio and video are live."))
        code = field("Room code").apply { inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS }
        root.addView(code)
        val initial = intent.getStringExtra("room_code").orEmpty()
        if (initial.isNotBlank()) code.setText(initial)
        root.addView(button("Join with camera and microphone") { join(true) })
        root.addView(button("Join without camera or microphone") { join(false) })
        notice = label("").apply { setTextColor(accent) }; root.addView(notice)
        if (initial.isNotBlank() && intent.getBooleanExtra("join_from_notification", false)) {
            intent.removeExtra("join_from_notification")
            // A notification opens this exact classroom without enabling the camera or microphone.
            join(false)
        }
    }

    private fun join(withMedia: Boolean) {
        if (connecting || room != null) return
        val roomCode = code.text.toString().trim().uppercase(Locale.US)
        if (!roomCode.matches(Regex("[A-Z0-9_-]{4,32}"))) { status("Enter a valid room code (4 to 32 letters or numbers)."); return }
        if (withMedia) {
            val needed = arrayOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA).filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
            if (needed.isNotEmpty()) { requestPermissions(needed.toTypedArray(), 31); status("Allow camera and microphone, then tap Join again."); return }
        }
        connecting = true; status("Connecting to classroom…")
        scope.launch {
            try {
                val access = withContext(Dispatchers.IO) { fetchAccess(roomCode) }
                val call = LiveKit.create(applicationContext)
                room = call
                launch { call.events.collect { event -> if (room === call) handleEvent(event) } }
                call.connect(access.getString("url"), access.getString("token"))
                classroomCode = roomCode
                receivedEvents.clear()
                showCall(roomCode)
                val session = getSharedPreferences("student", MODE_PRIVATE).getString("token", "").orEmpty()
                signals.start(roomCode, session)
                if (withMedia) {
                    microphoneOn = call.localParticipant.setMicrophoneEnabled(true)
                    cameraOn = call.localParticipant.setCameraEnabled(true)
                    updateControls()
                }
                refreshVideos()
            } catch (error: Exception) {
                endCall(error.message ?: "Could not join the classroom.")
            } finally { connecting = false }
        }
    }

    private fun fetchAccess(roomCode: String): JSONObject {
        val studentToken = getSharedPreferences("student", MODE_PRIVATE).getString("token", "").orEmpty()
        if (studentToken.isBlank()) throw IllegalStateException("Sign in again to join a classroom.")
        val connection = (URL("https://arounus.com/live/token").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"; doOutput = true; connectTimeout = 15000; readTimeout = 15000; instanceFollowRedirects = false
            setRequestProperty("X-Student-Token", studentToken)
            setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
        }
        try {
            connection.outputStream.use { it.write("room_code=${URLEncoder.encode(roomCode, "UTF-8")}".toByteArray()) }
            val response = (if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = JSONObject(response)
            if (connection.responseCode !in 200..299) throw IllegalStateException(json.optString("detail", "Could not join the classroom."))
            return json
        } finally { connection.disconnect() }
    }

    private fun showCall(roomCode: String) {
        root.removeAllViews()
        val title = intent.getStringExtra("class_name").orEmpty().ifBlank { "Live classroom" }
        val header = row(); header.addView(label(title, 22f), LinearLayout.LayoutParams(0, -2, 1f))
        header.addView(button("Leave") { finish() }); root.addView(header)
        voice.resume()
        notice = label("Connected").apply { setTextColor(accent) }; root.addView(notice)
        reconnect = label("", 15f).apply { setTextColor(Color.rgb(255, 218, 153)); visibility = View.GONE }
        root.addView(reconnect)
        val scroll = ScrollView(this)
        val stage = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        slides = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        videos = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        stage.addView(slides); stage.addView(videos)
        scroll.addView(stage); root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        val controls = row()
        micButton = button("") { toggleMic() }; controls.addView(micButton, LinearLayout.LayoutParams(0, -2, 1f))
        cameraButton = button("") { toggleCamera() }; controls.addView(cameraButton, LinearLayout.LayoutParams(0, -2, 1f))
        controls.addView(button("✋") { toggleHand() }, LinearLayout.LayoutParams(0, -2, 1f))
        root.addView(controls); updateControls()
        val classroomActions = row()
        classroomActions.addView(button("React") { chooseReaction() }, LinearLayout.LayoutParams(0, -2, 1f))
        classroomActions.addView(button("Attendees") { showAttendees() }, LinearLayout.LayoutParams(0, -2, 1f))
        classroomActions.addView(button("Share") {
            startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"; putExtra(Intent.EXTRA_TEXT, "https://arounus.com/live?room=$roomCode")
            }, "Share classroom link"))
        }, LinearLayout.LayoutParams(0, -2, 1f))
        root.addView(classroomActions)
        root.addView(label("Class chat", 19f))
        val chatScroll = ScrollView(this)
        chat = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        chatScroll.addView(chat); root.addView(chatScroll, LinearLayout.LayoutParams(-1, dp(130)))
        val composer = row(); chatInput = field("Message your class")
        composer.addView(chatInput, LinearLayout.LayoutParams(0, -2, 1f)); composer.addView(button("Send") { sendChat() })
        root.addView(button("Send a voice note") {
            if (peerId.isBlank()) status("Wait for the classroom connection.")
            else voice.recordClassroom(classroomCode, peerId, ::showVoiceNote)
        })
        root.addView(composer)
    }

    private fun updateControls() {
        if (::micButton.isInitialized) micButton.text = if (microphoneOn) "Mute" else "Unmute"
        if (::cameraButton.isInitialized) cameraButton.text = if (cameraOn) "Camera off" else "Camera on"
    }
    private fun toggleMic() {
        val call = room ?: return
        if (!microphoneOn && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 32); return
        }
        scope.launch { try { val next = !microphoneOn; if (call.localParticipant.setMicrophoneEnabled(next)) microphoneOn = next; updateControls() } catch (e: Exception) { status(e.message ?: "Microphone unavailable") } }
    }
    private fun toggleCamera() {
        val call = room ?: return
        if (!cameraOn && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 33); return
        }
        scope.launch { try { val next = !cameraOn; if (call.localParticipant.setCameraEnabled(next)) cameraOn = next; updateControls(); refreshVideos() } catch (e: Exception) { status(e.message ?: "Camera unavailable") } }
    }

    private fun showAttendees() {
        val call = room ?: return
        val names = listOf("You") + call.remoteParticipants.values.map { it.name ?: "Classmate" }.sorted()
        AlertDialog.Builder(this).setTitle("Attendees (${names.size})")
            .setItems(names.toTypedArray(), null).setPositiveButton("Done", null).show()
    }

    private fun showGrace(event: JSONObject?) {
        handler.removeCallbacks(graceClock)
        reconnectUntil = if (event == null) 0 else SystemClock.elapsedRealtime() + event.optInt("seconds").coerceIn(0, 3600) * 1000L
        if (!::reconnect.isInitialized) return
        reconnect.visibility = if (event == null) View.GONE else View.VISIBLE
        if (event != null) graceClock.run()
    }

    private fun handleSignal(event: JSONObject) {
        if (room == null) return
        when (event.optString("type")) {
            "welcome" -> {
                peerId = event.optString("selfId")
                showGrace(event.optJSONObject("tutorGrace"))
                event.optJSONObject("presentation")?.let(::displaySlide) ?: clearSlides()
                event.optJSONArray("voiceNotes").objects().forEach(::showVoiceNote)
            }
            "tutor-reconnecting" -> showGrace(event)
            "tutor-reconnected" -> {
                showGrace(null)
                status("The tutor has reconnected.")
                event.optJSONObject("presentation")?.let(::displaySlide)
            }
            "room-ended", "error" -> endCall(event.optString("message", "This classroom has ended."))
            "voice-note" -> showVoiceNote(event)
            "presentation-state", "presentation-page" -> displaySlide(event)
            "presentation-stop" -> if (event.optString("deck_id") == currentDeck) clearSlides()
            "reaction", "chat", "hand-raise" -> receiveEvent(event, event.optString("name", "Classmate"))
        }
    }

    private fun displaySlide(event: JSONObject) {
        if (!::slides.isInitialized) return
        val deck = event.optString("deck_id")
        val page = event.optInt("page")
        if (!deck.matches(Regex("[A-Za-z0-9_-]{16,64}")) || page !in 1..500) return
        if (event.optString("type") == "presentation-page" && deck != currentDeck) return
        currentDeck = deck
        val version = ++slideVersion
        slides.removeAllViews()
        slides.addView(label(event.optString("title").ifBlank { "Tutor’s presentation" } + " · Slide $page", 17f))
        val preview = ImageView(this).apply {
            adjustViewBounds = true; maxHeight = dp(280); contentDescription = "Tutor’s slide $page"
        }
        slides.addView(preview, LinearLayout.LayoutParams(-1, -2))
        scope.launch {
            val bitmap = withContext(Dispatchers.IO) {
                runCatching {
                    val connection = URL("https://arounus.com/live/slides/$deck/$page").openConnection() as HttpURLConnection
                    try {
                        connection.connectTimeout = 12000; connection.readTimeout = 12000
                        connection.instanceFollowRedirects = false
                        connection.inputStream.use { BitmapFactory.decodeStream(it) }
                    } finally { connection.disconnect() }
                }.getOrNull()
            }
            if (version != slideVersion || room == null) { bitmap?.recycle(); return@launch }
            if (bitmap == null) slides.addView(label("This slide could not load.")) else {
                preview.setImageBitmap(bitmap)
                preview.setOnClickListener {
                    val enlarged = ImageView(this@ClassroomActivity).apply { adjustViewBounds = true; setImageBitmap(bitmap); contentDescription = preview.contentDescription }
                    AlertDialog.Builder(this@ClassroomActivity).setView(enlarged).setPositiveButton("Close", null).show()
                }
            }
        }
    }

    private fun showVoiceNote(note: JSONObject) {
        val id = note.optString("id")
        if (!id.matches(Regex("[0-9a-f]{32}")) || !receivedEvents.add(id) || !::chat.isInitialized) return
        val author = note.optString("name", "Classmate")
        chat.addView(button("Play voice note · $author") {
            if (peerId.isBlank()) status("Wait for the classroom connection.")
            else voice.playClassroom(classroomCode, peerId, id)
        })
    }

    private fun clearSlides() {
        slideVersion++
        currentDeck = ""
        if (::slides.isInitialized) slides.removeAllViews()
    }

    private fun endCall(reason: String) {
        val call = room
        room = null
        signals.stop()
        voice.pause()
        showGrace(null)
        clearSlides()
        clearVideos()
        call?.disconnect()
        classroomCode = ""; peerId = ""; cameraOn = false; microphoneOn = false; handRaised = false
        showJoin()
        status(reason)
    }

    private suspend fun broadcast(event: JSONObject, topic: String): Boolean {
        val sent = peerId.isNotEmpty() && signals.send(event)
        val liveKit = runCatching { room?.localParticipant?.publishData(event.toString().toByteArray(Charsets.UTF_8), topic = topic) }.getOrNull()
        return sent || liveKit?.isSuccess == true
    }

    private fun receiveEvent(event: JSONObject, name: String) {
        val id = event.optString("id")
        if (id.isNotBlank() && !receivedEvents.add(id)) return
        if (receivedEvents.size > 350) receivedEvents.remove(receivedEvents.first())
        when (event.optString("type")) {
            "chat" -> appendChat(name, event.optString("text").take(500))
            "hand-raise" -> appendChat(name, if (event.optBoolean("raised")) "raised a hand" else "lowered a hand")
            "reaction" -> appendChat(name, "reacted ${event.optString("code")}")
            "recording-notice" -> appendChat("Classroom", event.optString("text"))
        }
    }

    private fun toggleHand() {
        handRaised = !handRaised
        val data = JSONObject().put("type", "hand-raise").put("raised", handRaised).put("id", UUID.randomUUID().toString())
        scope.launch { if (!broadcast(data, "classroom-event")) status("Could not send hand raise.") }
        status(if (handRaised) "Your hand is raised" else "Your hand is lowered")
    }
    private fun chooseReaction() {
        val reactions = listOf("👍 Like" to "like", "❤️ Love" to "love", "😄 Happy" to "happy", "😂 Laugh" to "laugh", "😮 Wow" to "wow", "😢 Sad" to "sad")
        AlertDialog.Builder(this).setTitle("React to the lesson")
            .setItems(reactions.map { it.first }.toTypedArray()) { _, index ->
                val data = JSONObject().put("type", "reaction").put("code", reactions[index].second).put("id", UUID.randomUUID().toString())
                scope.launch {
                    if (broadcast(data, "classroom-event")) appendChat("You", reactions[index].first)
                    else status("Could not send reaction.")
                }
            }.show()
    }
    private fun sendChat() {
        val text = chatInput.text.toString().trim().take(500); if (text.isEmpty()) return
        val data = JSONObject().put("type", "chat").put("text", text).put("id", UUID.randomUUID().toString())
        scope.launch {
            if (broadcast(data, "class-chat")) { appendChat("You", text); chatInput.setText("") } else status("Message could not reach the class.")
        }
    }
    private fun appendChat(sender: String, text: String) { if (::chat.isInitialized) chat.addView(label("$sender: $text", 14f)) }
    private fun handleEvent(event: RoomEvent) {
        when (event) {
            is RoomEvent.TrackSubscribed, is RoomEvent.TrackUnsubscribed, is RoomEvent.ParticipantConnected, is RoomEvent.ParticipantDisconnected -> refreshVideos()
            is RoomEvent.DataReceived -> {
                try {
                    val data = JSONObject(event.data.toString(Charsets.UTF_8))
                    receiveEvent(data, event.participant?.name ?: "Classmate")
                } catch (_: Exception) { }
            }
            is RoomEvent.Reconnecting -> status("Reconnecting your video call…")
            is RoomEvent.Reconnected -> status("Connected")
            is RoomEvent.Disconnected -> if (room != null) endCall("Classroom disconnected. Join again when your connection returns.")
            else -> Unit
        }
    }
    private fun refreshVideos() {
        val call = room ?: return; if (!::videos.isInitialized) return
        val tracks = mutableListOf<Pair<String, VideoTrack>>()
        call.localParticipant.getTrackPublication(Track.Source.CAMERA)?.track?.let { if (it is VideoTrack) tracks.add("You" to it) }
        call.remoteParticipants.values.forEach { participant ->
            listOf(Track.Source.CAMERA, Track.Source.SCREEN_SHARE).forEach { source ->
                (participant.getTrackPublication(source)?.track as? VideoTrack)?.let { tracks.add((participant.name ?: "Classmate") to it) }
            }
        }
        clearVideos()
        if (tracks.isEmpty()) videos.addView(label("Waiting for video. Audio and chat still work."))
        tracks.forEach { (name, track) ->
            videos.addView(label(name))
            val renderer = SurfaceViewRenderer(this)
            call.initVideoRenderer(renderer); track.addRenderer(renderer)
            videos.addView(renderer, LinearLayout.LayoutParams(-1, dp(190)))
            videoViews[track] = renderer
        }
    }
    private fun clearVideos() {
        videoViews.forEach { (track, renderer) -> track.removeRenderer(renderer); renderer.release() }
        videoViews.clear(); if (::videos.isInitialized) videos.removeAllViews()
    }
    override fun onResume() { super.onResume(); voice.resume() }
    override fun onPause() { voice.pause(); super.onPause() }
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        voice.permissionResult(requestCode, grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
    }

    override fun onDestroy() {
        signals.destroy()
        handler.removeCallbacks(graceClock)
        clearSlides()
        clearVideos()
        val call = room
        room = null
        call?.disconnect()
        scope.cancel()
        super.onDestroy()
    }
}
