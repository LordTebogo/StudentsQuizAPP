package com.arounus.student

import android.app.Activity
import android.app.AlertDialog
import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.graphics.Color
import android.graphics.BitmapFactory
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.speech.tts.TextToSpeech
import android.view.Gravity
import android.view.View
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import android.widget.*
import android.text.Editable
import android.text.TextUtils
import android.text.TextWatcher
import org.json.JSONArray
import org.json.JSONObject
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.io.File
import java.util.Locale
import java.util.ArrayDeque
import java.util.concurrent.Executors
import kotlin.concurrent.thread
import java.util.concurrent.atomic.AtomicBoolean
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging

class MainActivity : Activity() {
    private val base = "https://arounus.com"
    private lateinit var updateGate: FrameLayout
    private var updateCheckInFlight = false
    private data class AppRelease(val code: Long, val name: String, val downloadUrl: String, val notes: List<String>)
    private var availableUpdate: AppRelease? = null
    private var displayedUpdate: AppRelease? = null
    private var dismissedUpdateCode = 0L
    private var updateForeground = false
    private val updatePrefs by lazy { getSharedPreferences("student_app_updates", MODE_PRIVATE) }
    private lateinit var body: LinearLayout
    private lateinit var status: TextView
    private lateinit var topBar: LinearLayout
    private lateinit var bottomBar: LinearLayout
    private lateinit var chatComposer: LinearLayout
    private val chatMedia by lazy {
        ChatMedia(this, base, { refreshSessionIfNeeded(); token }, ::message, ::chatRolePath)
    }
    private var chatForeground = false
    private var activeLessonPlayer: VideoView? = null
    private var saveWrittenDraft: (() -> Unit)? = null
    private var scriptExport: Pair<String, String>? = null
    private val profileClient by lazy { okhttp3.OkHttpClient.Builder().followRedirects(false).build() }
    private var profilePhotoPicker: ((Uri) -> Unit)? = null
    private val navTabs = mutableMapOf<String, LinearLayout>()
    private val navBadges = mutableMapOf<String, TextView>()
    private var unreadNav = 0
    private var moduleUpdateCount = 0
    private var lessonUpdateCount = 0
    private val updateBadgeLock = Any()
    private val updateBadgePrefs by lazy { getSharedPreferences("student_content_updates", MODE_PRIVATE) }
    private val chatDrafts = mutableMapOf<String, Pair<String, Boolean>>()
    private lateinit var pageTitle: TextView
    private lateinit var pageSubtitle: TextView
    private lateinit var menuIcon: TextView
    private lateinit var searchIcon: TextView
    private lateinit var drawerLayer: FrameLayout
    private lateinit var pageScroll: ScrollView
    private data class Route(val key: String, val render: () -> Unit)
    private val routeHistory = ArrayDeque<Route>()
    private var currentRoute: Route? = null
    private var restoringRoute = false
    private var similarQuestionOpen = false
    private var backCallback: OnBackInvokedCallback? = null
    private var accountType = "student"
    private fun chatRolePath() = if (accountType == "lecturer") "lecturer" else "student"
    private fun chatTokenHeader() = if (accountType == "lecturer") "X-Lecturer-Token" else "X-Student-Token"
    @Volatile private var token: String = ""
    @Volatile private var offlineSession = false
    private lateinit var offlineLibrary: OfflineLibrary
    private var activeModule = ""
    private var activeSearchQuery = ""
    private val refreshLock = Any()
    private val syncingPending = AtomicBoolean(false)
    private val syncingModule = AtomicBoolean(false)
    private val resumingOnlineSession = AtomicBoolean(false)
    private var networkCallbackRegistered = false
    private val sessionHandler = Handler(Looper.getMainLooper())
    private val releaseHeartbeat = object : Runnable {
        override fun run() {
            if (chatForeground) {
                checkForAvailableUpdate()
                sessionHandler.postDelayed(this, 5 * 60 * 1000L)
            }
        }
    }
    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
            if (capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) {
                sessionHandler.post {
                    if (chatForeground) checkForAvailableUpdate()
                    syncWhenOnline()
                }
            }
        }
    }
    private val sessionHeartbeat = object : Runnable {
        override fun run() {
            syncWhenOnline()
            sessionHandler.postDelayed(this, 30 * 60 * 1000L)
        }
    }
    private var screenVersion = 0
    private var speech: TextToSpeech? = null
    private var funMuted = false
    private var funQuiz: JSONObject? = null
    private val funAnswers = mutableMapOf<Int, String>()
    private val funWrongAttempts = mutableMapOf<String, Int>()
    private var funIndex = 0
    private var funFeedback: LinearLayout? = null
    private val draftExecutor = Executors.newSingleThreadExecutor()
    private val ink = Color.rgb(22, 34, 57)
    private val muted = Color.rgb(100, 116, 139)
    private val baseBlue = Color.WHITE
    private val panel = Color.WHITE
    private val stroke = Color.rgb(224, 232, 241)
    private val cyan = Color.rgb(8, 124, 113)
    private val violet = Color.rgb(106, 76, 181)
    private val coral = Color.rgb(195, 54, 88)
    private val lime = Color.rgb(101, 128, 18)
    private val badgeModule = Color.rgb(111, 76, 190)
    private val badgeLesson = Color.rgb(13, 133, 119)
    private val badgeMessage = Color.rgb(204, 57, 91)
    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
    private fun shape(color: Int, radius: Int = 18, outline: Int? = null): GradientDrawable = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat(); if (outline != null) setStroke(dp(1), outline)
    }
    private fun gradient(): GradientDrawable = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.rgb(104, 73, 183), Color.rgb(26, 140, 133), Color.rgb(26, 97, 119))).apply { cornerRadius = dp(27).toFloat() }
    private fun text(value: String, size: Float, color: Int = ink, bold: Boolean = false): TextView = TextView(this).apply {
        this.text = value; textSize = size; setTextColor(color); if (bold) setTypeface(null, Typeface.BOLD)
    }
    private fun margin(top: Int = 0, bottom: Int = 0): LinearLayout.LayoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(top); bottomMargin = dp(bottom) }
    private fun accentFor(title: String): Int = when {
        title.contains("quiz", true) || title.contains("result", true) -> violet
        title.contains("lesson", true) || title.contains("module", true) -> cyan
        title.contains("chat", true) || title.contains("message", true) || title.contains("group", true) -> coral
        title.contains("live", true) || title.contains("classroom", true) -> lime
        title.contains("market", true) || title.contains("compress", true) || title.contains("premium", true) -> Color.rgb(255, 196, 111)
        else -> cyan
    }
    private fun iconFor(symbol: String, title: String): String {
        if (symbol in setOf("HD", "\u2726", "\u2728", "\u25b6", "\u2727")) return symbol
        return when {
            title.contains("quiz", true) || title.contains("result", true) -> "\u2726"
            title.contains("lesson", true) || title.contains("video", true) -> "\u25b6"
            title.contains("module", true) -> "\u25a6"
            title.contains("chat", true) || title.contains("message", true) -> "\u2709"
            title.contains("group", true) -> "\u25cf"
            title.contains("live", true) || title.contains("classroom", true) -> "\u25c9"
            title.contains("market", true) -> "\u2302"
            title.contains("profile", true) || title.contains("account", true) -> "\u263a"
            title.contains("search", true) -> "\u2315"
            else -> "\u2727"
        }
    }
    private fun card(container: LinearLayout = body): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; setPadding(dp(18), dp(18), dp(18), dp(18)); background = shape(panel, 22, stroke); elevation = dp(2).toFloat()
        container.addView(this, margin(12, 0))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("student", MODE_PRIVATE)
        accountType = prefs.getString("account_type", "student") ?: "student"
        token = prefs.getString(if (accountType == "lecturer") "lecturer_token" else "token", "") ?: ""
        availableUpdate = restoreAvailableUpdate()
        activeModule = getSharedPreferences("student", MODE_PRIVATE).getString("active_module", "") ?: ""
        if (accountType == "student") {
            moduleUpdateCount = updateBadgePrefs.getInt(badgeCountKey("modules"), 0)
            lessonUpdateCount = updateBadgePrefs.getInt(badgeCountKey("lessons"), 0)
            unreadNav = updateBadgePrefs.getInt(badgeCountKey("messages"), 0)
        }
        offlineLibrary = OfflineLibrary(this)
        registerNetworkObserver()
        speech = TextToSpeech(this) { status -> if (status == TextToSpeech.SUCCESS) speech?.language = Locale.ENGLISH }
        showShell()
        if (Build.VERSION.SDK_INT >= 33) {
            backCallback = OnBackInvokedCallback { handleBack() }
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback!!)
        }
        if (token.isEmpty()) showLogin() else showHome()
        if (token.isNotBlank()) ensureNotifications()
        openNotificationDestination(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        openNotificationDestination(intent)
    }

    private fun openNotificationDestination(intent: Intent?) {
        val tag = intent?.getStringExtra("notification_tag") ?: intent?.getStringExtra("tag") ?: ""
        val rawUrl = intent?.getStringExtra("notification_url") ?: intent?.getStringExtra("url") ?: ""
        if (rawUrl.isBlank() && tag.isBlank()) return
        val uri = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return
        if (uri.scheme != null && (uri.scheme != "https" || uri.host != "arounus.com")) return
        val path = uri.path.orEmpty()
        val desiredRole = when {
            path.startsWith("/lecturers") -> "lecturer"
            path.startsWith("/students") || path == "/live" -> "student"
            else -> chatRolePath()
        }
        if (token.isBlank() || offlineSession) {
            if (desiredRole == "lecturer") showTutorLogin()
            return
        }
        if (desiredRole != chatRolePath()) {
            message("This notification belongs to your other Arounus account. Sign in with that role to open it.")
            return
        }
        listOf("notification_tag", "notification_url", "tag", "url").forEach { intent?.removeExtra(it) }
        if (path == "/students/messages" || path == "/lecturers/messages") {
            showMessages()
            val groupId = uri.getQueryParameter("group")?.toIntOrNull()?.takeIf { it > 0 }
            if (groupId != null) {
                request("/${chatRolePath()}/chat-groups/$groupId") { data ->
                    val group = data.optJSONObject("group") ?: return@request
                    showGroupThread(groupId, group.optString("name", "Group chat"))
                }
                return
            }
            val messageId = uri.getQueryParameter("message")?.toIntOrNull()?.takeIf { it > 0 }
            val peerType = uri.getQueryParameter("peer_type").orEmpty()
            val peerId = uri.getQueryParameter("peer_id")?.toIntOrNull()
            if (messageId != null || (peerType in setOf("student", "lecturer", "admin", "landlord") && peerId != null)) {
                request("/${chatRolePath()}/messages") { data ->
                    val row = data.optJSONArray("items").objects().firstOrNull {
                        if (messageId != null) it.optInt("id") == messageId
                        else it.optString("peer_type") == peerType && it.optInt("peer_id") == peerId
                    }
                    if (row == null) { message("This message is no longer available on your account."); return@request }
                    val kind = row.optString("peer_type")
                    val id = row.optInt("peer_id")
                    val anonymous = if (kind != "admin" && row.isNull("peer_id")) row.optInt("id") else null
                    showConversation(kind, id, row.optString("peer_name", "Conversation"), anonymous)
                }
            }
            return
        }
        if (path == "/students" && chatRolePath() == "student") {
            val quizId = uri.getQueryParameter("quiz")?.toIntOrNull()?.takeIf { it > 0 }
            if (quizId != null) { showQuiz(quizId); return }
            if (tag.startsWith("quiz-")) {
                tag.removePrefix("quiz-").toIntOrNull()?.takeIf { it > 0 }?.let { showQuiz(it); return }
            }
        }
        if (path == "/live" && chatRolePath() == "student") {
            val room = uri.getQueryParameter("room").orEmpty().uppercase(Locale.ROOT)
            val module = uri.getQueryParameter("module")
            val tutor = uri.getQueryParameter("tutor")?.toIntOrNull()
            if (room.matches(Regex("[A-Z0-9_-]{4,32}"))) {
                openClassroom(module, tutor)
                request("/student/live-classrooms") { data ->
                    val session = data.optJSONArray("sessions").objects().firstOrNull { it.optString("room") == room }
                    if (session == null) { message("This live classroom has ended or is not available to your account."); return@request }
                    startActivity(Intent(this, ClassroomActivity::class.java)
                        .putExtra("room_code", room).putExtra("class_name", session.optString("module_name", "Live classroom"))
                        .putExtra("join_from_notification", true))
                }
                return
            }
            openClassroom(module, tutor); return
        }
        if (path == "/market" || (path == "/" && uri.getQueryParameter("messages") == "1")) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://arounus.com" + (if (uri.scheme == null) rawUrl else uri.encodedPath + "?" + uri.encodedQuery.orEmpty()))))
            return
        }
        if (tag.startsWith("message-") || tag.startsWith("module-message-") || tag.startsWith("admin-broadcast-")) showMessages()
    }

    override fun onDestroy() {
        sessionHandler.removeCallbacks(sessionHeartbeat)
        sessionHandler.removeCallbacks(releaseHeartbeat)
        if (networkCallbackRegistered) {
            runCatching { getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(networkCallback) }
            networkCallbackRegistered = false
        }
        if (Build.VERSION.SDK_INT >= 33) backCallback?.let { onBackInvokedDispatcher.unregisterOnBackInvokedCallback(it) }
        speech?.stop(); speech?.shutdown(); draftExecutor.shutdown(); super.onDestroy()
    }

    @Deprecated("Handled for older Android versions")
    override fun onBackPressed() { handleBack() }

    override fun onStart() {
        super.onStart()
        updateForeground = true
        dismissedUpdateCode = 0L
        showUpdateIfAvailable()
        checkForAvailableUpdate()
    }

    override fun onStop() {
        updateForeground = false
        hideUpdatePrompt()
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        chatForeground = true
        sessionHandler.removeCallbacks(releaseHeartbeat)
        sessionHandler.postDelayed(releaseHeartbeat, 5 * 60 * 1000L)
        chatMedia.resume()
        sessionHandler.removeCallbacks(sessionHeartbeat)
        sessionHandler.postDelayed(sessionHeartbeat, 30 * 60 * 1000L)
        syncWhenOnline()
        if (token.isNotBlank()) ensureNotifications()
        if (currentRoute?.key == "premium" && !offlineSession) showPremium()
    }

    override fun onPause() {
        chatForeground = false
        sessionHandler.removeCallbacks(releaseHeartbeat)
        activeLessonPlayer?.pause()
        saveWrittenDraft?.invoke()
        chatMedia.pause()
        sessionHandler.removeCallbacks(sessionHeartbeat)
        super.onPause()
    }

    private fun enterRoute(key: String, render: () -> Unit) {
        if (key == "home" || key == "login") routeHistory.clear()
        else if (!restoringRoute && currentRoute?.key != key) currentRoute?.let {
            routeHistory.addLast(it); if (routeHistory.size > 40) routeHistory.removeFirst()
        }
        currentRoute = Route(key, render)
        pageScroll.scrollTo(0, 0)
    }

    private fun handleBack() {
        if (::updateGate.isInitialized && updateGate.visibility == View.VISIBLE) {
            continueWithoutUpdate()
            return
        }
        if (drawerLayer.visibility == View.VISIBLE) { closeDrawer(); return }
        if (similarQuestionOpen && currentRoute?.key?.startsWith("quiz:") == true) {
            similarQuestionOpen = false; renderFunQuestion(funIndex); return
        }
        if (currentRoute?.key == "home" || currentRoute?.key == "login") {
            AlertDialog.Builder(this).setTitle("Exit Arounus Student?")
                .setMessage("Are you sure you want to leave the app?")
                .setNegativeButton("Stay", null).setPositiveButton("Exit") { _, _ -> finish() }.show()
            return
        }
        val previous = if (routeHistory.isEmpty()) null else routeHistory.removeLast()
        if (previous == null) { showHome(); return }
        restoringRoute = true
        try { currentRoute = previous; previous.render() } finally { restoringRoute = false }
    }

    private fun showShell() {
        window.statusBarColor = Color.WHITE; window.navigationBarColor = Color.WHITE
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        val frame = FrameLayout(this).apply { setBackgroundColor(Color.WHITE) }
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.WHITE) }
        val contentWidth = minOf(dp(760), resources.displayMetrics.widthPixels - dp(28)).coerceAtLeast(dp(300))
        val topWrap = FrameLayout(this)
        topBar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(dp(4), dp(8), dp(4), dp(6)); setBackgroundColor(Color.WHITE) }
        menuIcon = text("\u2630", 23f, ink).apply {
            gravity = Gravity.CENTER; contentDescription = "Open account menu"; background = shape(Color.rgb(247, 249, 252), 16, stroke)
            setOnClickListener { openDrawer() }
        }
        topBar.addView(menuIcon, LinearLayout.LayoutParams(dp(46), dp(46)))
        val brand = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, 0, 0) }
        pageTitle = text("", 21f, ink, true)
        brand.addView(pageTitle)
        pageSubtitle = text("LEARN  \u00b7  CONNECT  \u00b7  GROW", 9f, cyan, true).apply {
            setSingleLine(true)
            ellipsize = TextUtils.TruncateAt.END
        }
        brand.addView(pageSubtitle, LinearLayout.LayoutParams(-1, -2))
        topBar.addView(brand, LinearLayout.LayoutParams(0, -2, 1f))
        searchIcon = text("\u2315", 29f, cyan).apply {
            gravity = Gravity.CENTER; contentDescription = "Search modules and topics"; background = shape(Color.rgb(247, 249, 252), 16, stroke)
            setOnClickListener { showSearch() }
        }
        topBar.addView(searchIcon, LinearLayout.LayoutParams(dp(46), dp(46)))
        topWrap.addView(topBar, FrameLayout.LayoutParams(contentWidth, -2, Gravity.CENTER))
        root.addView(topWrap)

        pageScroll = ScrollView(this).apply { isFillViewport = true; isVerticalScrollBarEnabled = false; setBackgroundColor(Color.WHITE) }
        val bodyFrame = FrameLayout(this).apply { setBackgroundColor(Color.WHITE) }
        body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(4), dp(6), dp(4), dp(32)); setBackgroundColor(Color.WHITE) }
        bodyFrame.addView(body, FrameLayout.LayoutParams(contentWidth, -2, Gravity.TOP or Gravity.CENTER_HORIZONTAL))
        pageScroll.addView(bodyFrame, FrameLayout.LayoutParams(-1, -2))
        root.addView(pageScroll, LinearLayout.LayoutParams(-1, 0, 1f))

        val statusWrap = FrameLayout(this).apply { setBackgroundColor(Color.WHITE) }
        status = text("", 13f, cyan).apply { setPadding(dp(4), 0, dp(4), dp(4)) }
        statusWrap.addView(status, FrameLayout.LayoutParams(contentWidth, -2, Gravity.CENTER))
        root.addView(statusWrap)
        bottomBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; setPadding(dp(7), dp(7), dp(7), dp(8))
            background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(Color.WHITE, Color.rgb(246, 249, 253))).apply { cornerRadius = dp(25).toFloat(); setStroke(dp(1), stroke) }
            elevation = dp(5).toFloat()
        }
        val bottomWrap = FrameLayout(this).apply { setBackgroundColor(Color.WHITE) }
        bottomWrap.addView(bottomBar, FrameLayout.LayoutParams(minOf(dp(700), resources.displayMetrics.widthPixels - dp(20)).coerceAtLeast(dp(300)), -2, Gravity.CENTER))
        chatComposer = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; visibility = View.GONE; setPadding(dp(12), dp(8), dp(12), dp(10)); background = shape(Color.WHITE, 18, stroke) }
        val composerWrap = FrameLayout(this).apply { setBackgroundColor(Color.WHITE) }
        composerWrap.addView(chatComposer, FrameLayout.LayoutParams(contentWidth, -2, Gravity.CENTER))
        root.addView(composerWrap)

        val destinations = listOf("Overview" to "\u2302", "Modules" to "\u25a6", "Lessons" to "\u25b6", "Messages" to "\u2709")
        destinations.forEach { (label, symbol) ->
            val tab = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(0, dp(3), 0, dp(3)); minimumHeight = dp(56); isFocusable = true }
            val iconFrame = FrameLayout(this)
            iconFrame.addView(text(symbol, 21f, cyan, true).apply { gravity = Gravity.CENTER }, FrameLayout.LayoutParams(-1, -1))
            val badgeColor = when (label) { "Modules" -> badgeModule; "Lessons" -> badgeLesson; "Messages" -> badgeMessage; else -> badgeModule }
            val badge = text("", 10f, Color.WHITE, true).apply {
                gravity = Gravity.CENTER; minWidth = dp(20); minHeight = dp(20); setPadding(dp(4), 0, dp(4), 0)
                background = shape(badgeColor, 12); visibility = View.GONE
            }
            iconFrame.addView(badge, FrameLayout.LayoutParams(-2, dp(20), Gravity.TOP or Gravity.END).apply { topMargin = dp(-3); rightMargin = dp(7) })
            navBadges[label] = badge
            tab.addView(iconFrame, LinearLayout.LayoutParams(-1, dp(28)))
            tab.addView(text(label, 11f, muted).apply { gravity = Gravity.CENTER })
            tab.setOnClickListener {
                when (label) {
                    "Overview" -> showHome()
                    "Modules" -> showQuizModules()
                    "Lessons" -> showLessons()
                    "Messages" -> showMessages()
                }
            }
            navTabs[label] = tab
            bottomBar.addView(tab, LinearLayout.LayoutParams(0, dp(55), 1f))
        }
        root.addView(bottomWrap)
        frame.addView(root, FrameLayout.LayoutParams(-1, -1))
        drawerLayer = FrameLayout(this).apply { visibility = View.GONE }
        frame.addView(drawerLayer, FrameLayout.LayoutParams(-1, -1))
        updateGate = FrameLayout(this).apply {
            visibility = View.GONE
            setBackgroundColor(Color.argb(150, 22, 34, 57))
            isClickable = true
            isFocusable = true
        }
        frame.addView(updateGate, FrameLayout.LayoutParams(-1, -1))
        setContentView(frame)
        applyLearnerInsets(window, frame)
    }

    @Suppress("DEPRECATION")
    private fun installedVersionCode(): Long {
        val packageInfo = packageManager.getPackageInfo(packageName, 0)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            packageInfo.longVersionCode
        } else {
            packageInfo.versionCode.toLong()
        }
    }

    private fun releaseNotes(raw: JSONArray?): List<String> {
        if (raw == null) return emptyList()
        return (0 until minOf(raw.length(), 12)).mapNotNull { index ->
            (raw.opt(index) as? String)?.trim()?.take(300)?.takeIf { it.isNotEmpty() }
        }
    }

    private fun restoreAvailableUpdate(): AppRelease? {
        val code = updatePrefs.getLong("available_version_code", updatePrefs.getLong("required_version_code", 0L))
        if (code <= installedVersionCode()) {
            updatePrefs.edit().clear().apply()
            return null
        }
        val name = updatePrefs.getString("available_version_name", updatePrefs.getString("required_version_name", ""))
            .orEmpty().ifBlank { code.toString() }
        val notes = runCatching { JSONArray(updatePrefs.getString("release_notes", "[]")) }.getOrNull()
        return AppRelease(code, name, trustedUpdateDownloadUrl(updatePrefs.getString("download_url", "").orEmpty()), releaseNotes(notes))
    }

    private fun checkForAvailableUpdate() {
        if (!::updateGate.isInitialized || updateCheckInFlight || !updateForeground) return
        updateCheckInFlight = true
        thread(name = "arounus-update-check") {
            var published: JSONObject? = null
            try {
                val url = URL("$base/static/downloads/android-latest.json?check=${System.currentTimeMillis()}")
                val connection = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 6000
                    readTimeout = 6000
                    useCaches = false
                    setRequestProperty("Cache-Control", "no-cache, no-store, max-age=0")
                    setRequestProperty("Pragma", "no-cache")
                }
                try {
                    if (connection.responseCode == HttpURLConnection.HTTP_OK) {
                        published = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                    }
                } finally {
                    connection.disconnect()
                }
            } catch (_: Exception) { /* An unavailable connection must never prevent opening the app. */ }
            runOnUiThread {
                updateCheckInFlight = false
                if (isFinishing || isDestroyed) return@runOnUiThread
                val localVersion = installedVersionCode()
                val latest = published
                if (latest != null) {
                    val remoteVersion = latest.optLong("versionCode", 0L)
                    if (remoteVersion > localVersion) {
                        val update = AppRelease(remoteVersion,
                            latest.optString("versionName", "").trim().take(40).ifBlank { remoteVersion.toString() },
                            trustedUpdateDownloadUrl(latest.optString("downloadUrl", "")),
                            releaseNotes(latest.optJSONArray("releaseNotes")))
                        availableUpdate = update
                        updatePrefs.edit()
                            .remove("required_version_code").remove("required_version_name")
                            .putLong("available_version_code", update.code)
                            .putString("available_version_name", update.name)
                            .putString("download_url", update.downloadUrl)
                            .putString("release_notes", JSONArray(update.notes).toString())
                            .apply()
                    } else if (remoteVersion > 0L) {
                        updatePrefs.edit().clear().apply()
                        availableUpdate = null
                    }
                }
                showUpdateIfAvailable()
            }
        }
    }

    private fun trustedUpdateDownloadUrl(candidate: String): String {
        return try {
            val uri = Uri.parse(candidate)
            if (uri.scheme.equals("https", ignoreCase = true) && uri.host?.equals("arounus.com", ignoreCase = true) == true) {
                uri.toString()
            } else {
                "$base/students/android/download"
            }
        } catch (_: Exception) {
            "$base/students/android/download"
        }
    }

    private fun hideUpdatePrompt() {
        if (!::updateGate.isInitialized) return
        updateGate.visibility = View.GONE
        updateGate.removeAllViews()
        displayedUpdate = null
    }

    private fun continueWithoutUpdate() {
        dismissedUpdateCode = maxOf(dismissedUpdateCode, displayedUpdate?.code ?: availableUpdate?.code ?: 0L)
        hideUpdatePrompt()
    }

    private fun showUpdateIfAvailable() {
        if (!updateForeground || !::updateGate.isInitialized || isFinishing || isDestroyed) return
        val update = availableUpdate
        if (update == null || update.code <= installedVersionCode() || update.code <= dismissedUpdateCode) {
            hideUpdatePrompt()
            return
        }
        if (displayedUpdate == update && updateGate.visibility == View.VISIBLE) return
        displayedUpdate = update
        activeLessonPlayer?.pause()
        currentFocus?.let { focused ->
            (getSystemService(INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager)
                .hideSoftInputFromWindow(focused.windowToken, 0)
            focused.clearFocus()
        }
        updateGate.removeAllViews()
        updateGate.visibility = View.VISIBLE
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(24), dp(24), dp(22))
            background = shape(panel, 24, stroke)
        }
        val banner = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = gradient()
            setPadding(dp(18), dp(16), dp(18), dp(18))
        }
        banner.addView(text("AROUNUS STUDENT  \u00b7  VERSION ${update.name}", 11f, Color.rgb(215, 255, 235), true))
        banner.addView(text("A new update is ready!", 24f, Color.WHITE, true), margin(8, 0))
        card.addView(banner, margin(0, 16))
        card.addView(text("What's new", 18f, ink, true), margin(0, 8))
        if (update.notes.isEmpty()) {
            card.addView(text("Release notes are not available yet.", 14f, muted), margin(0, 12))
        } else {
            update.notes.forEach { note ->
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.TOP }
                row.addView(text("\u2022", 18f, cyan, true), LinearLayout.LayoutParams(dp(20), -2))
                row.addView(text(note, 14f, ink), LinearLayout.LayoutParams(0, -2, 1f))
                card.addView(row, margin(0, 9))
            }
        }
        card.addView(text("You can update now or keep learning with your current version.", 13f, muted), margin(6, 16))
        val downloadButton = text("Update now", 16f, Color.WHITE, true).apply {
            gravity = Gravity.CENTER
            setPadding(dp(18), dp(15), dp(18), dp(15))
            background = shape(cyan, 16)
            isClickable = true
            isFocusable = true
            contentDescription = "Download the available Arounus Student update"
            setOnClickListener {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(trustedUpdateDownloadUrl(update.downloadUrl))))
                } catch (_: Exception) {
                    Toast.makeText(this@MainActivity, "Could not open the Arounus download page.", Toast.LENGTH_SHORT).show()
                }
            }
        }
        card.addView(downloadButton, margin(0, 10))
        val continueButton = text("Continue without updating", 15f, cyan, true).apply {
            gravity = Gravity.CENTER
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = shape(Color.rgb(239, 249, 245), 16, stroke)
            isClickable = true
            isFocusable = true
            setOnClickListener { continueWithoutUpdate() }
        }
        card.addView(continueButton, margin())
        val scroll = ScrollView(this).apply {
            isVerticalScrollBarEnabled = false
            isFillViewport = false
            addView(card, FrameLayout.LayoutParams(-1, -2))
        }
        val width = minOf(dp(460), (resources.displayMetrics.widthPixels - dp(40)).coerceAtLeast(dp(240)))
        updateGate.addView(scroll, FrameLayout.LayoutParams(width, -2, Gravity.CENTER).apply {
            topMargin = dp(20)
            bottomMargin = dp(20)
        })
    }

    private fun updateNavigation() {
        val key = currentRoute?.key.orEmpty()
        val active = when {
            key.startsWith("lesson") -> "Lessons"
            key.startsWith("module") || key.startsWith("quiz") -> "Modules"
            key == "messages" || key == "contacts" || key.startsWith("conversation") || key.startsWith("group:") || key.startsWith("group-settings:") || key.startsWith("chat-group") -> "Messages"
            else -> "Overview"
        }
        navTabs.forEach { (label, tab) ->
            val selected = label == active
            tab.isSelected = selected
            tab.background = if (selected) GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(Color.rgb(198, 246, 233), Color.rgb(226, 249, 235))).apply {
                cornerRadius = dp(16).toFloat()
            } else null
            val iconFrame = tab.getChildAt(0) as FrameLayout
            (iconFrame.getChildAt(0) as TextView).setTextColor(if (selected) Color.rgb(16, 92, 79) else muted)
            val caption = tab.getChildAt(1) as TextView
            caption.setTextColor(if (selected) Color.rgb(16, 92, 79) else muted)
            if (selected) caption.setTypeface(null, Typeface.BOLD) else caption.setTypeface(null, Typeface.NORMAL)
            val count = when (label) {
                "Modules" -> moduleUpdateCount
                "Lessons" -> lessonUpdateCount
                "Messages" -> unreadNav
                else -> 0
            }
            navBadges[label]?.apply {
                text = if (count > 99) "99+" else count.toString()
                background = shape(when (label) { "Modules" -> badgeModule; "Lessons" -> badgeLesson; else -> badgeMessage }, 12)
                visibility = if (count > 0) View.VISIBLE else View.GONE
                contentDescription = count.toString() + " new " + label.lowercase(Locale.ROOT)
            }
            tab.contentDescription = if (count > 0) label + ", " + count + " new or unread" else label
        }
    }
    private fun closeDrawer() { drawerLayer.visibility = View.GONE; drawerLayer.removeAllViews() }
    private fun openClassroom(module: String? = null, tutorId: Int? = null) {
        enterRoute("live:${module.orEmpty()}:${tutorId ?: 0}") { openClassroom(module, tutorId) }
        heading("Live classrooms")
        if (offlineSession) { line("Connect to join a live classroom."); return }
        secondaryButton("Enter a room code") { startActivity(Intent(this, ClassroomActivity::class.java)) }
        secondaryButton("Refresh active classrooms") { openClassroom(module, tutorId) }
        val path = "/student/live-classrooms" + if (module == null) "" else
            "/${Uri.encode(module)}" + if (tutorId == null) "" else "/$tutorId"
        request(path) { data ->
            val rooms = listOfNotNull(data.optJSONObject("selected")) +
                data.optJSONArray(if (module == null) "sessions" else "alternatives").objects()
            if (rooms.isEmpty()) line("No tutors are live for your modules right now.")
            rooms.forEach { session ->
                val code = session.optString("room")
                if (code.matches(Regex("[A-Z0-9_-]{4,32}"))) {
                    val name = session.optString("module_name", session.optString("module_code"))
                    featureCard("●", name, "${session.optString("tutor_name", "Tutor")} · Live classroom") {
                        startActivity(Intent(this, ClassroomActivity::class.java)
                            .putExtra("room_code", code).putExtra("class_name", name))
                    }
                }
            }
        }
    }

    private fun openDrawer() {
        if (!signedIn()) return
        drawerLayer.removeAllViews()
        drawerLayer.addView(View(this).apply { setBackgroundColor(Color.argb(180, 1, 5, 15)); setOnClickListener { closeDrawer() } }, FrameLayout.LayoutParams(-1, -1))
        val width = minOf(dp(350), (resources.displayMetrics.widthPixels * 0.82f).toInt())
        val drawer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(22), dp(34), dp(22), dp(20)); background = shape(Color.WHITE, 0) }
        val drawerScroll = ScrollView(this).apply { isVerticalScrollBarEnabled = false; background = shape(Color.WHITE, 0) }
        drawerScroll.addView(drawer)
        drawerLayer.addView(drawerScroll, FrameLayout.LayoutParams(width, -1, Gravity.START))
        drawer.addView(text("AROUNUS", 13f, cyan, true))
        drawer.addView(text(getSharedPreferences("student", MODE_PRIVATE).getString("full_name", "Student") ?: "Student", 24f, ink, true), margin(14, 4))
        drawer.addView(text("Your account", 14f, muted), margin(0, 20))
        fun entry(symbol: String, label: String, action: () -> Unit) {
            drawer.addView(text("${iconFor("?", label)}    $label", 16f, ink).apply {
                setPadding(dp(12), dp(15), dp(12), dp(15)); background = shape(Color.rgb(247, 249, 252), 15, stroke)
                setOnClickListener { closeDrawer(); action() }
            }, margin(4, 0))
        }
        if (accountType == "lecturer") {
            entry("C", "Chats") { showMessages() }
            entry("G", "Groups") { showChatGroups() }
            entry("M", "Module robot") { showModuleRobot() }
            entry("X", "Sign out") { unregisterNotifications(); token = ""; accountType = "student"; getSharedPreferences("student", MODE_PRIVATE).edit().remove("lecturer_token").remove("account_type").apply(); showLogin() }
            drawerLayer.visibility = View.VISIBLE; return
        }
        entry("◎", "My profile") { showAccount() }
        entry("▦", "Browse modules") { showQuizModules() }
        entry("▦", "Manage modules") { showModules() }
        entry("✦", "My results") { showResults(getSharedPreferences("student", MODE_PRIVATE).getString("student_number", "") ?: "") }
        entry("◉", "Community posts") { showPosts() }
        entry("✉", "Messages") { showMessages() }
        entry("↗", "Market") { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(base))) }
        entry("◉", "Live classrooms") { openClassroom() }
        entry("★", "Premium video") { showPremium() }
        entry("▧", "Compress media") { startActivity(Intent(this, MediaToolActivity::class.java)) }
        if (offlineSession) entry("↻", "Sign in to sync") { showLogin() }
        entry("◇", "Request account deletion") { showDeletionRequest() }
        entry("↪", "Sign out") { unregisterNotifications(); chatDrafts.clear(); unreadNav = 0; token = ""; getSharedPreferences("student", MODE_PRIVATE).edit().clear().apply(); showLogin() }
        drawerLayer.visibility = View.VISIBLE
    }

    private fun heading(value: String) {
        activeLessonPlayer?.stopPlayback()
        activeLessonPlayer = null
        saveWrittenDraft?.invoke()
        saveWrittenDraft = null
        screenVersion++; body.removeAllViews(); message("")
        val auth = !signedIn()
        topBar.visibility = if (auth) View.GONE else View.VISIBLE
        bottomBar.visibility = if (auth || accountType == "lecturer") View.GONE else View.VISIBLE
        updateNavigation()
        chatComposer.visibility = View.GONE
        chatComposer.removeAllViews()
        pageScroll.setBackgroundColor(baseBlue)
        pageTitle.text = value
        pageSubtitle.text = "LEARN  \u00b7  CONNECT  \u00b7  GROW"
        pageSubtitle.textSize = 9f
        pageSubtitle.setTextColor(cyan)
        pageSubtitle.setTypeface(null, Typeface.BOLD)
        pageSubtitle.contentDescription = null
        menuIcon.text = "\u2630"
        menuIcon.contentDescription = "Open account menu"
        menuIcon.setOnClickListener { openDrawer() }
        menuIcon.visibility = View.VISIBLE
        searchIcon.text = "\u2315"
        searchIcon.textSize = 29f
        searchIcon.contentDescription = "Search modules and topics"
        searchIcon.setOnClickListener { showSearch() }
        searchIcon.visibility = if (accountType == "lecturer") View.INVISIBLE else View.VISIBLE
        if (auth) {
            val intro = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(20), dp(20), dp(20)); background = gradient()
            }
            val identity = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
            val logo = ImageView(this).apply {
                setImageResource(R.drawable.app_icon); scaleType = ImageView.ScaleType.CENTER_CROP
                background = shape(Color.WHITE, 15); clipToOutline = true; contentDescription = "Arounus logo"
            }
            identity.addView(logo, LinearLayout.LayoutParams(dp(54), dp(54)))
            val brand = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(13), 0, 0, 0) }
            brand.addView(text("AROUNUS", 12f, Color.WHITE, true))
            brand.addView(text(if (value.contains("Tutor", true)) "TEACH  \u00b7  INSPIRE  \u00b7  GROW" else "LEARN  \u00b7  CONNECT  \u00b7  GROW", 9f, cyan, true), margin(3, 0))
            identity.addView(brand)
            intro.addView(identity)
            intro.addView(text(value, 27f, Color.WHITE, true), margin(20, 5))
            intro.addView(text(when {
                value.contains("Create", true) -> "Your next chapter starts here."
                value.contains("Reset", true) -> "A fresh start is only a few steps away."
                value.contains("Tutor", true) -> "Make room for the next big idea."
                else -> "Big ideas start here. Keep going."
            }, 15f, Color.rgb(228, 239, 250)))
            body.addView(intro, margin(10, 8))
        }
    }
    private fun field(hintText: String, password: Boolean = false): EditText = EditText(this).also {
        it.hint = hintText; it.setHintTextColor(muted); it.setTextColor(ink); it.textSize = 15f
        it.setSingleLine(true); it.minHeight = dp(56); it.setPadding(dp(17), dp(13), dp(17), dp(13)); it.background = shape(Color.WHITE, 18, stroke)
        it.setSelectAllOnFocus(false)
        if (password) it.inputType = 129
        body.addView(it, margin(8, 3))
    }
    private fun message(value: String) { status.text = value }
    private fun signedIn(): Boolean = token.isNotEmpty() || offlineSession
    private fun hasValidatedInternet(): Boolean = runCatching {
        val manager = getSystemService(ConnectivityManager::class.java)
        val network = manager.activeNetwork ?: return@runCatching false
        val capabilities = manager.getNetworkCapabilities(network) ?: return@runCatching false
        capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }.getOrDefault(false)
    private fun registerNetworkObserver() {
        runCatching {
            getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(networkCallback)
            networkCallbackRegistered = true
        }
    }
    private fun syncWhenOnline() {
        if (!hasValidatedInternet() || accountType != "student") return
        if (offlineSession) {
            resumeOnlineSession()
            return
        }
        if (token.isBlank()) return
        syncOnOpen()
        refreshVisibleOnlineContent()
    }
    private fun resumeOnlineSession() {
        if (!hasValidatedInternet() || !offlineSession) return
        val storedToken = getSharedPreferences("student", MODE_PRIVATE).getString("token", "").orEmpty()
        if (storedToken.isBlank()) {
            runOnUiThread {
                if (!isDestroyed && offlineSession && hasValidatedInternet()) {
                    showLogin()
                    message("You're online. Sign in to sync your current learning.")
                }
            }
            return
        }
        if (!resumingOnlineSession.compareAndSet(false, true)) return
        val requestedOnScreen = screenVersion
        thread {
            val offlineAccount = studentNumber()
            token = storedToken
            refreshSessionIfNeeded()
            val profile = runCatching { rawFetch("/student/me")?.let(::JSONObject) }.getOrNull()
            val profileMatches = profile?.optString("student_number").orEmpty().equals(offlineAccount, ignoreCase = true)
            runOnUiThread {
                resumingOnlineSession.set(false)
                if (isDestroyed || !hasValidatedInternet()) return@runOnUiThread
                if (!profileMatches) {
                    token = ""
                    offlineSession = false
                    if (profile != null) getSharedPreferences("student", MODE_PRIVATE).edit().remove("token").apply()
                    showLogin()
                    message("You're online. Sign in to sync your current learning.")
                    return@runOnUiThread
                }
                offlineSession = false
                message("Back online. Syncing your learning.")
                syncPendingSubmissions()
                syncOnOpen()
                if (requestedOnScreen == screenVersion) refreshVisibleOnlineContent()
            }
        }
    }
    private fun refreshVisibleOnlineContent() {
        val route = currentRoute ?: return
        val safeToRefresh = route.key in setOf("home", "quiz-modules", "modules", "lessons", "results", "account", "premium", "search") ||
            route.key.startsWith("module:")
        if (safeToRefresh) runCatching { route.render() }
    }
    private fun badgeCountKey(section: String): String = "count:" + studentNumber() + ":" + section
    private fun responseItems(payload: String): JSONArray? = runCatching {
        val trimmed = payload.trimStart()
        if (trimmed.startsWith("[")) JSONArray(trimmed) else JSONObject(trimmed).optJSONArray("items")
    }.getOrNull()
    private fun moduleFingerprints(items: JSONArray?): Set<String> {
        val entries = mutableSetOf<String>()
        for (index in 0 until (items?.length() ?: 0)) {
            val module = items?.optJSONObject(index) ?: continue
            val code = module.optString("module_code").trim()
            if (code.isBlank()) continue
            entries += "module|$code|${module.optString("module_name", code).trim()}"
            val content = module.optJSONArray("search_items") ?: JSONArray()
            for (itemIndex in 0 until content.length()) {
                val item = content.optJSONObject(itemIndex) ?: continue
                if (item.optString("type").equals("lesson", ignoreCase = true)) continue
                entries += listOf("content", code, item.optString("type"), item.optString("id"),
                    item.optString("title").take(180), item.optString("topic").take(120),
                    item.optString("content_version")).joinToString("|")
            }
        }
        return entries
    }
    private fun lessonFingerprints(items: JSONArray?): Set<String> {
        val entries = mutableSetOf<String>()
        for (index in 0 until (items?.length() ?: 0)) {
            val lesson = items?.optJSONObject(index) ?: continue
            entries += listOf("lesson", lesson.optString("id"), lesson.optString("module_code"),
                lesson.optString("title").take(180), lesson.optString("topic").take(120),
                lesson.optString("description").take(400), lesson.optString("created_at").take(48),
                lesson.optString("content_version")).joinToString("|")
        }
        return entries
    }
    private fun updateContentSnapshot(section: String, current: Set<String>, viewed: Boolean = false) {
        val account = studentNumber()
        if (account.isBlank()) return
        val route = currentRoute?.key.orEmpty()
        val isVisible = viewed || when (section) {
            "modules" -> route == "quiz-modules" || route.startsWith("module:") || route.startsWith("quiz:")
            "lessons" -> route == "lessons" || route.startsWith("lesson:")
            else -> false
        }
        synchronized(updateBadgeLock) {
            val key = "snapshot:$account:$section"
            val previous = updateBadgePrefs.getStringSet(key, null)?.toSet()
            val oldCount = updateBadgePrefs.getInt("count:$account:$section", 0)
            val added = if (previous == null) 0 else current.count { it !in previous }
            val removed = if (previous == null) 0 else previous.count { it !in current }
            val changedItems = maxOf(added, removed)
            val nextCount = if (isVisible) 0 else (oldCount + changedItems).coerceAtMost(99)
            updateBadgePrefs.edit().putStringSet(key, current.toSet()).putInt("count:$account:$section", nextCount).apply()
            when (section) {
                "modules" -> moduleUpdateCount = nextCount
                "lessons" -> lessonUpdateCount = nextCount
            }
        }
        sessionHandler.post { if (!isDestroyed) updateNavigation() }
    }
    private fun updateUnreadMessageBadge(count: Int) {
        val safeCount = count.coerceAtLeast(0)
        synchronized(updateBadgeLock) {
            unreadNav = safeCount
            updateBadgePrefs.edit().putInt(badgeCountKey("messages"), safeCount).apply()
        }
        sessionHandler.post { if (!isDestroyed) updateNavigation() }
    }
    private fun syncOnOpen() {
        if (accountType != "student" || token.isBlank() || offlineSession || !hasValidatedInternet()) return
        thread {
            refreshSessionIfNeeded()
            if (rawFetch("/student/me") == null) return@thread
            syncPendingSubmissions()
            val number = studentNumber()
            rawFetch("/student/quiz-modules")?.let { payload ->
                offlineLibrary.put(number, "/student/quiz-modules", "", payload)
                updateContentSnapshot("modules", moduleFingerprints(responseItems(payload)))
            }
            rawFetch("/student/lessons")?.let { payload ->
                offlineLibrary.put(number, "/student/lessons", "", payload)
                updateContentSnapshot("lessons", lessonFingerprints(responseItems(payload)))
            }
            rawFetch("/student/messages/unread")?.let { payload ->
                val count = runCatching { JSONObject(payload).optInt("count") }.getOrDefault(0)
                updateUnreadMessageBadge(count)
            }
            val module = activeModule
            if (module.isNotBlank()) syncActiveModule(module, false)
        }
    }
    private fun ensureNotifications() {
        if (FirebaseApp.getApps(this).isEmpty()) return
        getSystemService(android.app.NotificationManager::class.java).createNotificationChannel(
            android.app.NotificationChannel("student_updates", "Arounus updates", android.app.NotificationManager.IMPORTANCE_DEFAULT))
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            val settings = getSharedPreferences("student", MODE_PRIVATE)
            if (!settings.getBoolean("notification_permission_asked", false)) {
                settings.edit().putBoolean("notification_permission_asked", true).apply()
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 11)
            }
            return
        }
        val session = token
        val role = chatRolePath()
        if (session.isBlank() || offlineSession) return
        FirebaseMessaging.getInstance().token.addOnSuccessListener { deviceToken ->
            if (token == session && chatRolePath() == role) thread {
                StudentMessagingService.registerDevice(role, session, deviceToken)
            }
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        chatMedia.permissionResult(requestCode, grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
        if (requestCode == 11 && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) ensureNotifications()
    }

    @Deprecated("Receives the documented Android document picker result")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        chatMedia.activityResult(requestCode, resultCode, data)
        if (requestCode == 73) {
            val callback = profilePhotoPicker
            profilePhotoPicker = null
            if (resultCode == RESULT_OK) data?.data?.let { callback?.invoke(it) }
        }
        if (requestCode == 72) {
            val export = scriptExport
            scriptExport = null
            if (resultCode == RESULT_OK && export != null) data?.data?.let { saveScript(export, it) }
        }
    }

    private fun unregisterNotifications() {
        if (FirebaseApp.getApps(this).isEmpty() || token.isBlank()) return
        val oldSession = token
        val role = chatRolePath()
        val header = chatTokenHeader()
        FirebaseMessaging.getInstance().token.addOnSuccessListener { deviceToken -> thread {
            runCatching {
                val connection = (URL("$base/$role/notifications/android").openConnection() as HttpURLConnection).apply {
                    requestMethod = "DELETE"; connectTimeout = 10000; readTimeout = 10000
                    setRequestProperty(header, oldSession)
                    setRequestProperty("Content-Type", "application/json")
                    doOutput = true
                }
                connection.outputStream.use { it.write(JSONObject().put("token", deviceToken).toString().toByteArray()) }
                connection.inputStream.close(); connection.disconnect()
            }
        } }
    }
    private fun studentNumber(): String = getSharedPreferences("student", MODE_PRIVATE).getString("student_number", "") ?: ""
    private fun showError(value: String) {
        message(value)
        Toast.makeText(this, value, Toast.LENGTH_LONG).show()
    }
    private fun button(label: String, action: () -> Unit) {
        body.addView(Button(this).apply {
            text = label; textSize = 15f; isAllCaps = false; setTypeface(null, Typeface.BOLD); minHeight = dp(54)
            setTextColor(Color.rgb(8, 28, 38)); background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(cyan, Color.rgb(143, 248, 193))).apply { cornerRadius = dp(18).toFloat() }; backgroundTintList = null
            elevation = dp(3).toFloat(); stateListAnimator = null; setOnClickListener { action() }
        }, margin(12, 3))
    }
    private fun secondaryButton(label: String, action: () -> Unit) {
        body.addView(Button(this).apply {
            text = label; textSize = 14f; isAllCaps = false; setTextColor(ink); minHeight = dp(49)
            background = shape(Color.rgb(247, 249, 252), 17, stroke); backgroundTintList = null; stateListAnimator = null; setOnClickListener { action() }
        }, margin(8, 2))
    }
    private fun authLinks(vararg actions: Pair<String, () -> Unit>) {
        val links = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        actions.forEach { (label, action) ->
            links.addView(text(label, 13f, violet, true).apply {
                gravity = Gravity.CENTER; setPadding(dp(8), dp(12), dp(8), dp(12)); isClickable = true; isFocusable = true
                setOnClickListener { action() }
            }, LinearLayout.LayoutParams(0, -2, 1f))
        }
        body.addView(links, margin(4, 2))
    }
    private fun line(value: String) { body.addView(text(value, 15f, muted).apply { setPadding(dp(2), dp(8), dp(2), dp(8)) }) }
    private fun emptyState(symbol: String, title: String, detail: String) {
        val view = card().apply { gravity = Gravity.CENTER; setPadding(dp(26), dp(34), dp(26), dp(34)) }
        view.addView(text(iconFor(symbol, title), 34f, accentFor(title), true).apply { gravity = Gravity.CENTER })
        view.addView(text(title, 20f, ink, true).apply { gravity = Gravity.CENTER }, margin(12, 4))
        view.addView(text(detail, 15f, muted).apply { gravity = Gravity.CENTER })
    }
    private fun featureCard(symbol: String, title: String, detail: String, container: LinearLayout = body, action: () -> Unit) {
        val accent = accentFor(title)
        val view = card(container).apply {
            setOnClickListener { action() }; isFocusable = true
            background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.WHITE, Color.rgb(249, 251, 254))).apply { cornerRadius = dp(23).toFloat(); setStroke(dp(1), stroke) }
            setPadding(dp(15), dp(15), dp(15), dp(15))
        }
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        row.addView(text(iconFor(symbol, title), 22f, accent, true).apply {
            gravity = Gravity.CENTER
            background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.argb(38, Color.red(accent), Color.green(accent), Color.blue(accent)), Color.rgb(243, 246, 251))).apply { cornerRadius = dp(16).toFloat() }
        }, LinearLayout.LayoutParams(dp(52), dp(52)))
        val copy = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(14), 0, dp(6), 0) }
        copy.addView(text(title, 16f, ink, true).apply { maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END })
        copy.addView(text(detail, 13f, muted).apply { maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END }, margin(4, 0))
        row.addView(copy, LinearLayout.LayoutParams(0, -2, 1f)); row.addView(text("\u203a", 27f, accent, true))
        view.addView(row)
    }
    private fun showSearch() {
        if (!signedIn()) return
        enterRoute("search") { showSearch() }
        heading("Search learning")
        val input = field("Search a subject, topic or title")
        input.setText(activeSearchQuery)
        val results = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        body.addView(results, margin(12, 0))
        request("/student/quiz-modules") { data ->
            val modules = data.optJSONArray("items").objects().filter {
                !offlineSession || it.optString("module_code") == activeModule
            }
            fun render(query: String) {
                results.removeAllViews()
                if (query.isBlank()) {
                    results.addView(text(if (offlineSession) "Search your saved module." else "Search all your enrolled modules.", 15f, muted))
                    return
                }
                var matches = 0
                fun hit(title: String, detail: String, action: () -> Unit) {
                    if (matches < 50) { featureCard("›", title, detail, results, action); matches++ }
                }
                for (module in modules) {
                    val code = module.optString("module_code")
                    val name = module.optString("module_name", code)
                    if (learnerSearchMatches(query, code, name)) hit(name, code) { showModuleContent(code) }
                    for (item in module.optJSONArray("search_items").objects()) {
                        val id = item.optInt("id")
                        val title = item.optString("title")
                        val type = item.optString("type", "quiz")
                        val topic = item.optString("topic")
                        val label = assessmentLabel(type)
                        val route = if (type == "lesson") "/student/lesson/$id" else "/student/quiz/$id"
                        if (id > 0 && title.isNotBlank() && learnerSearchMatches(query, title, topic, code, name, type, label) &&
                            (!offlineSession || offlineLibrary.get(studentNumber(), route) != null)) {
                            hit(title, listOf(label, name, topic).filter(String::isNotBlank).joinToString(" · ")) {
                                if (type == "lesson") showLesson(id) else showQuiz(id)
                            }
                        }
                    }
                }
                if (matches == 0) results.addView(text("No matching learning material.", 15f, muted))
            }
            input.addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                    activeSearchQuery = s?.toString().orEmpty()
                    render(activeSearchQuery)
                }
                override fun afterTextChanged(s: Editable?) = Unit
            })
            render(input.text.toString())
        }
    }

    private fun showLogin() {
        accountType = "student"
        offlineSession = false
        enterRoute("login") { showLogin() }
        heading("Student sign in")
        val identifier = field("Student number or email")
        val password = field("Password", true)
        button("Sign in") {
            if (identifier.text.isBlank() || password.text.isBlank()) { message("Enter your username or email and password."); return@button }
            val enteredPassword = password.text.toString().toCharArray()
            request("/students/login", "POST", JSONObject().put("identifier", identifier.text.toString().trim()).put("password", String(enteredPassword))) { data ->
                token = data.getString("token")
                saveSession(data)
                offlineLibrary.saveAccount(studentNumber(), getSharedPreferences("student", MODE_PRIVATE).getString("full_name", "Student") ?: "Student", identifier.text.toString().trim(), enteredPassword)
                enteredPassword.fill('\u0000')
                showHome()
                openNotificationDestination(intent)
            }
        }
        secondaryButton("Use saved learning offline") {
            if (hasValidatedInternet()) {
                message("You're online. Sign in to load and sync current learning.")
                return@secondaryButton
            }
            val result = offlineLibrary.authenticate(identifier.text.toString(), password.text.toString().toCharArray())
            if (result == null) { showError("Sign in online once on this device before using offline learning."); return@secondaryButton }
            token = ""; offlineSession = true
            val prefs = getSharedPreferences("student", MODE_PRIVATE)
            val sessionFor = prefs.getString("student_number", "").orEmpty()
            val edit = prefs.edit().putString("student_number", result.first).putString("full_name", result.second)
            if (!sessionFor.equals(result.first, ignoreCase = true)) edit.remove("token")
            edit.apply()
            showHome()
        }
        authLinks("Create account" to { showRegister() }, "Tutor sign in" to { showTutorLogin() })
        authLinks("Forgot password?" to { showReset() })
    }

    private fun showTutorLogin() {
        enterRoute("tutor-login") { showTutorLogin() }
        heading("Tutor sign in")
        line("Sign in with your approved Arounus tutor account.")
        val email = field("Tutor email")
        val password = field("Password", true)
        button("Sign in as tutor") {
            if (email.text.isBlank() || password.text.isBlank()) { message("Enter your tutor email and password."); return@button }
            request("/lecturers/login", "POST", JSONObject().put("email", email.text.toString().trim()).put("password", password.text.toString())) { data ->
                accountType = "lecturer"; token = data.getString("token"); offlineSession = false
                val lecturer = data.optJSONObject("lecturer") ?: JSONObject()
                getSharedPreferences("student", MODE_PRIVATE).edit().remove("token").putString("account_type", "lecturer")
                    .putString("lecturer_token", token).putString("lecturer_name", lecturer.optString("full_name", "Tutor")).apply()
                showTutorHome()
                ensureNotifications()
                openNotificationDestination(intent)
            }
        }
        secondaryButton("Back to student sign in") { showLogin() }
    }

    private fun showTutorHome() {
        enterRoute("tutor-home") { showTutorHome() }
        heading("Tutor workspace")
        line("Find and message Arounus learners and tutors, or manage your groups.")
        featureCard("✉", "Chats", "Search registered learning accounts and start a conversation.") { showMessages() }
        featureCard("\u2726", "Group chats", "Bring your study group together.") { showChatGroups() }
        featureCard("\u2728", "Study buddy", "Find quizzes, tasks and live sessions.") { showModuleRobot() }
        secondaryButton("Sign out") {
            unregisterNotifications()
            token = ""; accountType = "student"
            getSharedPreferences("student", MODE_PRIVATE).edit().remove("account_type").remove("lecturer_token").apply()
            showLogin()
        }
    }

    private fun showRegister() {
        enterRoute("register") { showRegister() }
        heading("Create student account")
        val username = field("Student number or username")
        val name = field("Full name")
        val email = field("Email")
        val password = field("Password (at least 8 characters)", true)
        val confirm = field("Confirm password", true)
        button("Create account") {
            val values = listOf(username, name, email, password, confirm).map { it.text.toString().trim() }
            if (values.any { it.isEmpty() } || values[3].length < 8 || values[3] != values[4]) {
                message("Complete every field. Passwords must match and be at least 8 characters."); return@button
            }
            val form = mapOf("username" to values[0], "full_name" to values[1], "email" to values[2], "password" to values[3], "confirm_password" to values[4])
            request("/students/register", "POST", form = form) { data ->
                token = data.getString("token")
                saveSession(data)
                showHome()
                openNotificationDestination(intent)
            }
        }
        secondaryButton("Back to sign in") { showLogin() }
    }

    private fun saveSession(data: JSONObject) {
        val student = data.optJSONObject("student") ?: JSONObject()
        getSharedPreferences("student", MODE_PRIVATE).edit()
            .putString("token", token)
            .putString("account_type", "student")
            .remove("lecturer_token")
            .putString("student_number", student.optString("student_number"))
            .putString("full_name", student.optString("full_name"))
            .apply()
        offlineSession = false
        syncOnOpen()
        ensureNotifications()
    }

    private fun showReset() {
        enterRoute("reset") { showReset() }
        heading("Reset password")
        val email = field("Account email")
        button("Email me a code") {
            if (email.text.isBlank()) { message("Enter your account email."); return@button }
            request("/students/password-reset/request", "POST", JSONObject().put("email", email.text.toString().trim())) {
                message(it.optString("message", "Check your email for a reset code."))
            }
        }
        val code = field("Reset code")
        val password = field("New password", true)
        button("Set new password") {
            if (code.text.isBlank() || password.text.length < 8) { message("Enter your code and a password of at least 8 characters."); return@button }
            if (email.text.isBlank()) { message("Enter your account email."); return@button }
            request("/students/password-reset/confirm", "POST", JSONObject().put("email", email.text.toString().trim()).put("code", code.text.toString().trim()).put("new_password", password.text.toString())) {
                showLogin(); message("Password updated. Sign in with your new password.")
            }
        }
        secondaryButton("Back to sign in") { showLogin() }
    }

    private fun showHome() {
        if (accountType == "lecturer") { showTutorHome(); return }
        if (!signedIn()) { showLogin(); return }
        enterRoute("home") { showHome() }
        heading("Learning")
        if (offlineSession && hasValidatedInternet()) {
            line("You're online. Syncing your current learning…")
            resumeOnlineSession()
            return
        }
        fun display(profile: JSONObject) {
            val number = profile.optString("student_number")
            val name = profile.optString("full_name").ifBlank { "Student" }
            getSharedPreferences("student", MODE_PRIVATE).edit()
                .putString("student_number", number).putString("full_name", name).apply()
            if (!offlineSession && profile.has("module_selection_completed") && !profile.optBoolean("module_selection_completed")) {
                showModules(); return
            }
            if (!offlineSession) learnerFetch("/${chatRolePath()}/messages/unread") { value ->
                if (value != null) updateUnreadMessageBadge(value.optInt("count"))
                updateNavigation()
            }
            val hero = card().apply {
                background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.rgb(103, 71, 184), Color.rgb(42, 131, 144), Color.rgb(23, 40, 66)))
                    .apply { cornerRadius = dp(27).toFloat() }
            }
            hero.addView(text("YOUR STUDY SPACE  \u2726", 10f, Color.rgb(203, 255, 235), true))
            hero.addView(text("Hi, ${name.trim().substringBefore(' ')}", 29f, Color.WHITE, true), margin(10, 0))
            hero.addView(text("Your next win starts right here.", 14f, Color.rgb(232, 237, 255)), margin(3, 3))
            val progress = text(if (offlineSession) "Saved learning is available offline." else "Loading your progress.", 14f, Color.rgb(237, 244, 255))
            hero.addView(progress, margin(5, 0))
            val meter = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
                visibility = View.GONE
                progressTintList = android.content.res.ColorStateList.valueOf(Color.rgb(221, 249, 142))
                progressBackgroundTintList = android.content.res.ColorStateList.valueOf(Color.argb(85, 255, 255, 255))
            }
            hero.addView(meter, LinearLayout.LayoutParams(-1, dp(12)).apply { topMargin = dp(9) })
            val quick = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
            fun quickPick(label: String, symbol: String, action: () -> Unit) {
                quick.addView(text("$symbol  $label", 12f, ink, true).apply {
                    gravity = Gravity.CENTER; setPadding(dp(13), dp(10), dp(13), dp(10)); isClickable = true; isFocusable = true
                    background = shape(Color.rgb(247, 249, 252), 15, stroke); setOnClickListener { action() }
                }, LinearLayout.LayoutParams(-2, -2).apply { rightMargin = dp(7) })
            }
            quickPick("Modules", "\u25a6") { showQuizModules() }
            quickPick("Study buddy", "\u2727") { showModuleRobot() }
            quickPick("Chats", "\u2709") { showMessages() }
            val quickScroll = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; addView(quick) }
            body.addView(text("JUMP BACK IN", 10f, muted, true), margin(4, 0))
            body.addView(quickScroll, margin(6, 2))
            var modules: List<JSONObject>? = null
            var results: List<JSONObject>? = null
            fun updateProgress() {
                val data = learnerProgress(modules ?: return, results ?: return)
                progress.text = if (data.total > 0)
                    "${data.completed} of ${data.total} assessments completed · ${data.lessons} video lessons"
                else "${modules.orEmpty().size} modules · ${data.lessons} video lessons"
                meter.max = data.total.coerceAtLeast(1)
                meter.progress = data.completed.coerceAtMost(meter.max)
                meter.visibility = if (data.total > 0) View.VISIBLE else View.GONE
            }
            val opportunities = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            body.addView(opportunities, margin(16, 3))
            if (!offlineSession) {
                learnerFetch("/student/quiz-modules") { value ->
                    if (value == null) progress.text = "Progress is temporarily unavailable."
                    else { modules = value.optJSONArray("items").objects(); updateProgress() }
                }
                if (number.isNotBlank()) learnerFetch("/results/${Uri.encode(number)}", true) { value ->
                    if (value == null) progress.text = "Progress is temporarily unavailable."
                    else { results = value.optJSONArray("items").objects(); updateProgress() }
                }
                learnerFetch("/student/quiz-opportunities") { value ->
                    val quizzes = value?.optJSONArray("items").objects()
                    if (quizzes.isNotEmpty()) {
                        opportunities.addView(text("Continue learning", 21f, ink, true), margin(0, 4))
                        quizzes.forEach { quiz ->
                            val resume = quiz.optString("status") == "resume"
                            val date = learnerDate(quiz.optString(if (resume) "draft_updated_at" else "created_at"))
                            val detail = listOf(if (resume) "Resume" else "Start", quiz.optString("module_code"), date)
                                .filter(String::isNotBlank).joinToString(" · ")
                            featureCard(if (resume) "▶" else "\u2726", quiz.optString("title", "Quiz"), detail, opportunities) {
                                showQuiz(quiz.optInt("id"))
                            }
                        }
                    }
                }
            }
            body.addView(text("Your workspace", 21f, ink, true), margin(15, 3))
            featureCard("▤", "My modules", "Tutors, quizzes, tests and examinations") { showQuizModules() }
            featureCard("▶", "Video lessons", "Browse by module and topic") { showLessons() }
            featureCard("✓", "My results", "Scores and marked scripts") { showResults(number) }
            featureCard("✉", "Messages", "Contact your tutors") { showMessages() }
            featureCard("●", "Live classrooms", "Join an active class or enter a room code") { openClassroom() }
            featureCard("HD", "Premium video", "Check video access and plans") { showPremium() }
            featureCard("↘", "Compress media", "Resize pictures and videos") { startActivity(Intent(this, MediaToolActivity::class.java)) }
            if (!offlineSession) secondaryButton("Open learner website") {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$base/learning?role=learner")))
            }
        }
        if (offlineSession) display(JSONObject().put("student_number", studentNumber()).put("full_name",
            getSharedPreferences("student", MODE_PRIVATE).getString("full_name", "Student")))
        else request("/student/me", done = ::display)
    }

    private fun showAccount() {
        enterRoute("account") { showAccount() }
        heading("My account")
        request("/student/me") { profile ->
            val panel = card()
            remoteImage(profile.optString("profile_image_url"), panel, 88, "Profile photo")
            panel.addView(text(profile.optString("full_name", "Student"), 23f, ink, true))
            panel.addView(text(profile.optString("student_number"), 14f, muted), margin(5, 0))
            secondaryButton("Edit profile") { showProfile(profile) }
            secondaryButton("Request account deletion") { showDeletionRequest() }
        }
    }

    private fun showPremium() {
        enterRoute("premium") { showPremium() }
        heading("Premium video")
        if (offlineSession) { line("Connect to check your current video access and plans."); return }
        request("/billing/premium/me") { account ->
            line(if (account.optBoolean("active")) "Premium video is active." else "Premium video is not active.")
            val until = account.optString("until")
            if (until.isNotBlank() && until != "null") line("Access until: $until")
            request("/billing/premium/plans") { plans ->
                val providers = buildList {
                    if (plans.optBoolean("checkout_available")) add("PayU" to "payu")
                    if (plans.optBoolean("paystack_available")) add("Paystack" to "paystack")
                }
                val items = plans.optJSONArray("plans") ?: JSONArray()
                for (i in 0 until items.length()) {
                    val plan = items.optJSONObject(i) ?: continue
                    val price = plan.optInt("amount_cents") / 100.0
                    featureCard("★", plan.optString("label"), "R${String.format(Locale.US, "%.2f", price)}") {
                        if (account.optBoolean("lifetime")) { message("Lifetime access is already active."); return@featureCard }
                        if (providers.isEmpty()) { message("Checkout is temporarily unavailable."); return@featureCard }
                        val planId = plan.optString("id")
                        AlertDialog.Builder(this).setTitle("Choose a payment provider")
                            .setItems(providers.map { it.first }.toTypedArray()) { _, selected ->
                                request("/billing/premium/checkout", "POST", JSONObject().put("plan", planId).put("provider", providers[selected].second)) { checkout ->
                                    val checkoutUrl = checkout.optString("checkout_url")
                                    if (checkoutUrl.startsWith("https://")) startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(checkoutUrl)))
                                    else message("The payment page could not be opened.")
                                }
                            }.show()
                    }
                }
            }
        }
    }

    private fun showProfile(profile: JSONObject) {
        enterRoute("profile") { showProfile(profile) }
        heading("My profile")
        val version = screenVersion
        val name = field("Full name").apply { setText(profile.optString("full_name")) }
        val phone = field("Phone").apply { setText(profile.optString("phone")) }
        val institution = field("Institution").apply { setText(profile.optString("institution")) }
        val bio = field("About you").apply { setText(profile.optString("bio")) }
        var photo: Uri? = null
        val photoLabel = text("", 14f, chatMuted).also { body.addView(it, margin(8, 0)) }
        secondaryButton("Choose profile photo") {
            profilePhotoPicker = { uri -> if (version == screenVersion) { photo = uri; photoLabel.text = "Photo selected" } }
            try {
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    type = "image/" + "*"; addCategory(Intent.CATEGORY_OPENABLE)
                }, 73)
            } catch (_: android.content.ActivityNotFoundException) { message("No photo picker is available.") }
        }
        button("Save profile") {
            if (name.text.isBlank()) { message("Full name is required."); return@button }
            val form = mapOf("full_name" to name.text.toString(), "phone" to phone.text.toString(),
                "institution" to institution.text.toString(), "bio" to bio.text.toString())
            val image = photo
            if (image == null) request("/student/me", "PUT", form = form) { showAccount(); message("Profile saved.") }
            else saveProfilePhoto(form, image, version)
        }
    }

    private fun saveProfilePhoto(fields: Map<String, String>, image: Uri, version: Int) {
        if (offlineSession || token.isBlank()) { message("Connect to update your profile."); return }
        val account = studentNumber()
        message("Saving profile…")
        thread {
            val result = runCatching {
                val mime = contentResolver.getType(image)?.takeIf { it in setOf("image/jpeg", "image/png", "image/webp", "image/heic") }
                    ?: error("Choose a JPEG, PNG, WebP or HEIC picture.")
                val file = contentResolver.openInputStream(image)?.use { input ->
                    val bytes = ByteArray(5 * 1024 * 1024 + 1)
                    var size = 0
                    while (size < bytes.size) {
                        val count = input.read(bytes, size, bytes.size - size)
                        if (count == -1) break
                        size += count
                    }
                    check(size in 1 until bytes.size) { "Choose a picture up to 5 MB." }
                    bytes.copyOf(size)
                } ?: error("The selected picture could not be opened.")
                refreshSessionIfNeeded()
                val session = token
                check(session.isNotBlank() && studentNumber() == account) { "Sign in again to update your profile." }
                val body = okhttp3.MultipartBody.Builder().setType(okhttp3.MultipartBody.FORM).apply {
                    fields.forEach { (key, value) -> addFormDataPart(key, value) }
                    addFormDataPart("profile_image", "profile.${mime.substringAfter('/')}", file.toRequestBody(mime.toMediaType()))
                }.build()
                val request = okhttp3.Request.Builder().url("$base/student/me").put(body).header("X-Student-Token", session).build()
                profileClient.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) {
                        val detail = runCatching { JSONObject(response.body?.string().orEmpty()).optString("detail") }.getOrNull()
                        error(detail?.takeIf(String::isNotBlank) ?: "The profile could not be saved.")
                    }
                }
            }
            runOnUiThread {
                if (version != screenVersion || isDestroyed) return@runOnUiThread
                result.onSuccess { showAccount(); message("Profile saved.") }
                    .onFailure { message(it.message ?: "Could not save the profile.") }
            }
        }
    }

    private fun showModules() {
        if (!signedIn()) { showLogin(); return }
        enterRoute("modules") { showModules() }
        heading("Manage modules")
        if (offlineSession) {
            line("Connect to add a subject or grade.")
            secondaryButton("Browse saved learning") { showQuizModules() }
            return
        }
        request("/student/module-enrollment") { data ->
            val selected = data.optJSONArray("module_codes")
            val current = if (selected == null) emptySet() else (0 until selected.length()).map(selected::optString).toSet()
            val completed = data.optBoolean("completed")
            val available = data.optJSONArray("available_modules").objects()
            val names = available.filter { it.optString("module_code") in current }.map { it.optString("module_name") }
            if (names.isNotEmpty()) line("Enrolled: ${names.joinToString()}")
            val search = field("Find your subject or grade")
            val choices = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            val wanted = if (completed) mutableSetOf() else current.toMutableSet()
            body.addView(choices, margin(6, 0))
            fun render(query: String) {
                choices.removeAllViews()
                val visible = available.filter {
                    val code = it.optString("module_code")
                    (!completed || code !in current) && learnerSearchMatches(query, code, it.optString("module_name"), it.optString("group"))
                }.groupBy { it.optString("group", "Subjects") }
                if (visible.isEmpty()) choices.addView(text("No matching subjects.", 15f, muted), margin(10, 0))
                visible.forEach { (group, modules) ->
                    choices.addView(text(group, 17f, violet, true), margin(12, 3))
                    modules.forEach { item ->
                        val code = item.optString("module_code")
                        choices.addView(CheckBox(this).apply {
                            text = item.optString("module_name", code)
                            isChecked = code in wanted
                            setTextColor(ink)
                            textSize = 15f
                            minimumHeight = dp(46)
                            buttonTintList = android.content.res.ColorStateList.valueOf(cyan)
                            setOnCheckedChangeListener { _, checked -> if (checked) wanted.add(code) else wanted.remove(code) }
                        })
                    }
                }
            }
            search.addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = render(s?.toString().orEmpty())
                override fun afterTextChanged(s: Editable?) = Unit
            })
            render("")
            button(if (completed) "Add selected subjects" else "Save module selection") {
                if (wanted.isEmpty()) { message("Select at least one subject."); return@button }
                val path = if (completed) "/student/modules/add" else "/student/module-enrollment"
                request(path, if (completed) "POST" else "PUT", JSONObject().put("module_codes", JSONArray(wanted.toList()))) {
                    showQuizModules()
                }
            }
        }
    }

    private fun showQuizModules() {
        enterRoute("quiz-modules") { showQuizModules() }
        heading("My modules")
        if (!offlineSession) secondaryButton("Manage subjects") { showModules() }
        request("/student/quiz-modules") { data ->
            val allModules = data.optJSONArray("items")
            val modules = allModules.objects().filter { !offlineSession || it.optString("module_code") == activeModule }
            if (!offlineSession && hasValidatedInternet()) updateContentSnapshot("modules", moduleFingerprints(allModules), viewed = true)
            if (modules.isEmpty()) emptyState("?", "No modules available", if (offlineSession) "Open a module online before studying it offline." else "Choose your subjects to see their learning material.")
            modules.forEach { item ->
                val code = item.optString("module_code")
                val name = item.optString("module_name", code)
                val detail = item.optInt("quiz_count").toString() + " assessments · " + item.optInt("lesson_count") + " lessons"
                featureCard("?", name, detail) { showModuleContent(code, moduleName = name) }
            }
        }
    }
    private fun showModuleContent(
        code: String, tutorId: Int? = null, tutorName: String = "", section: String = "", moduleName: String = code
    ) {
        activateModule(code)
        enterRoute("module:$code:${tutorId ?: 0}:$section") { showModuleContent(code, tutorId, tutorName, section, moduleName) }
        heading(if (section.isNotEmpty()) section else tutorName.ifBlank { moduleName })
        if (tutorId == null && section.isEmpty()) {
            request("/student/module-tutors/${Uri.encode(code)}") { data ->
                val tutors = data.optJSONArray("items").objects()
                if (tutors.isEmpty()) showTutorContent(code, null, tutorName, section, moduleName)
                else {
                    featureCard("▤", "All learning material", moduleName) { showModuleContent(code, section = "Library", moduleName = moduleName) }
                    for (tutor in tutors) {
                        val name = tutor.optString("full_name", "Tutor")
                        val detail = "${tutor.optInt("quiz_count")} assessments · ${tutor.optInt("lesson_count")} lessons"
                        featureCard("◉", name, detail) { showModuleContent(code, tutor.optInt("id"), name, moduleName = moduleName) }
                    }
                }
            }
        } else showTutorContent(code, tutorId, tutorName, section, moduleName)
    }

    private fun showTutorContent(code: String, tutorId: Int?, tutorName: String, section: String, moduleName: String) {
        fun openFolder(folder: String) = showModuleContent(code, tutorId, tutorName, folder, moduleName)
        if (section == "Video lessons") {
            showLessonList(code, tutorId)
            return
        }
        if (section.isEmpty() || section == "Library") {
            if (!offlineSession) featureCard("●", "Join live classroom", tutorName.ifBlank { moduleName }) { openClassroom(code, tutorId) }
            request("/student/quizzes/by-module/${Uri.encode(code)}") { quizData ->
                val quizzes = quizData.optJSONArray("items").objects().filter { tutorId == null || it.optInt("lecturer_id") == tutorId }
                for ((type, folder) in listOf("quiz" to "Quizzes", "test" to "Tests", "exam" to "Examinations")) {
                    featureCard("▤", folder, "${quizzes.count { assessmentType(it) == type }} available") { openFolder(folder) }
                }
                val lessonAction = { openFolder("Video lessons") }
                val lessonPath = "/student/lessons?module_code=${Uri.encode(code)}"
                learnerFetch(lessonPath) { data ->
                    val lessons = data?.optJSONArray("items").objects().filter { tutorId == null || it.optInt("lecturer_id") == tutorId }
                    featureCard("▶", "Video lessons", if (data == null) "Browse videos" else "${lessons.size} available", action = lessonAction)
                }
            }
            return
        }
        request("/student/quizzes/by-module/${Uri.encode(code)}") { data ->
            val all = data.optJSONArray("items").objects().filter { tutorId == null || it.optInt("lecturer_id") == tutorId }
            if (section == "Quizzes") {
                val quizzes = all.filter { assessmentType(it) == "quiz" }
                featureCard("⚡", "Fun quizzes", "${quizzes.count { it.optBoolean("is_fun") }} available") { openFolder("Fun quizzes") }
                featureCard("\u26a1", "Challenging quizzes", "${quizzes.count { !it.optBoolean("is_fun") }} available") { openFolder("Challenging quizzes") }
                return@request
            }
            val filtered = all.filter { item ->
                when (section) {
                    "Fun quizzes" -> assessmentType(item) == "quiz" && item.optBoolean("is_fun")
                    "Challenging quizzes" -> assessmentType(item) == "quiz" && !item.optBoolean("is_fun")
                    "Tests" -> assessmentType(item) == "test"
                    "Examinations" -> assessmentType(item) == "exam"
                    else -> false
                }
            }
            if (filtered.isEmpty()) emptyState("▤", "Nothing published yet", "New material will appear here as tutors publish it.")
            filtered.forEach { item ->
                val topic = item.optString("topic")
                val result = if (item.optBoolean("completed")) {
                    "${item.optString("total_score")} / ${item.optString("max_score")}" +
                        if (item.optBoolean("fully_marked")) " · Final" else " · Awaiting marking"
                } else ""
                val detail = listOf(topic, result).filter(String::isNotBlank).joinToString(" · ")
                featureCard(if (item.optBoolean("is_fun")) "⚡" else "\u2726", item.optString("title"), detail.ifBlank { assessmentLabel(assessmentType(item)) }) {
                    showQuiz(item.optInt("id"))
                }
            }
        }
    }

    private fun showQuiz(id: Int) {
        enterRoute("quiz:$id") { showQuiz(id) }
        heading("Quiz")
        request("/student/quiz/$id") { quiz ->
            if (!offlineSession) activateModule(quiz.optString("module_code", activeModule))
            if (quiz.optBoolean("is_fun")) {
                funQuiz = quiz; funAnswers.clear(); funWrongAttempts.clear()
                if (offlineSession) { renderFunQuestion(0); line("Connect to check Fun Quiz answers and save your result."); return@request }
                request("/student/quiz/$id/draft") { draft ->
                    val saved = draft.optJSONArray("answers") ?: JSONArray()
                    for (i in 0 until saved.length()) {
                        val item = saved.optJSONObject(i) ?: continue
                        funAnswers[item.optInt("question_id")] = item.optString("answer")
                    }
                    val count = quiz.optJSONArray("questions")?.length() ?: 0
                    renderFunQuestion(draft.optInt("current_question").coerceIn(0, (count - 1).coerceAtLeast(0)))
                }
                return@request
            }

            openWrittenQuiz(id, quiz)
        }
    }

    private fun openWrittenQuiz(id: Int, quiz: JSONObject) {
        val path = "/student/quiz/$id/draft"
        val account = studentNumber()
        val title = quiz.optString("title", "Quiz")
        learnerFetch(path) { remote ->
            val allowOfflineDraft = offlineSession || !hasValidatedInternet()
            val local = if (allowOfflineDraft) runCatching { offlineLibrary.get(account, path)?.let(::JSONObject) }.getOrNull() else null
            val draft = if (allowOfflineDraft && (remote == null || learnerTimestamp(local?.optString("updated_at").orEmpty()) >
                learnerTimestamp(remote.optString("updated_at")))) local else remote
            val saved = draft?.optJSONArray("answers").objects().associate { it.optInt("question_id") to it.optString("answer") }
            if (remote != null && draft === remote && saved.isNotEmpty()) {
                val stored = remote.toString()
                draftExecutor.execute { runCatching { offlineLibrary.put(account, path, "", stored) } }
            }
            heading(title)
            val questions = quiz.optJSONArray("questions") ?: JSONArray()
            val counter = text("", 14f, chatMuted)
            body.addView(counter, margin(4, 5))
            val version = screenVersion
            var dirty = false
            var submitting = false
            var lastSaved = ""
            lateinit var answers: List<Pair<Int, () -> String>>
            fun snapshot() = JSONArray().also { data ->
                answers.forEach { (qid, answer) -> data.put(JSONObject().put("question_id", qid).put("answer", answer())) }
            }
            fun updateProgress() {
                val completed = answers.count { (_, answer) -> answer().isNotBlank() }
                counter.text = "$completed of ${answers.size} answered"
            }
            val flush = Runnable {
                if (!dirty || submitting) return@Runnable
                val answerData = snapshot()
                val signature = answerData.toString()
                if (signature == lastSaved) return@Runnable
                dirty = false
                lastSaved = signature
                val payload = JSONObject().put("answers", answerData).put("current_question", 0)
                    .put("updated_at", java.time.Instant.now().toString()).toString()
                val currentToken = token
                draftExecutor.execute {
                    runCatching {
                        offlineLibrary.put(account, path, "", payload)
                        if (!offlineSession && currentToken.isNotBlank() && token == currentToken && studentNumber() == account) {
                            rawFetch(path, "PUT", payload)
                        }
                    }
                }
            }
            answers = showQuestions(questions, saved) {
                dirty = true
                updateProgress()
                sessionHandler.removeCallbacks(flush)
                sessionHandler.postDelayed(flush, 700)
            }
            updateProgress()
            saveWrittenDraft = { sessionHandler.removeCallbacks(flush); flush.run() }
            secondaryButton("Save and continue later") {
                saveWrittenDraft?.invoke()
                showQuizModules()
                message("Draft saved on this device.")
            }
            button("Submit answers") {
                if (submitting) return@button
                if (answers.none { (_, answer) -> answer().isNotBlank() }) {
                    message("Answer at least one question before submitting.")
                    return@button
                }
                val payload = submission(answers)
                saveWrittenDraft?.invoke()
                submitting = true
                draftExecutor.execute {
                    runOnUiThread {
                        if (version != screenVersion || isDestroyed) return@runOnUiThread
                        request("/quiz/$id/submit", "POST", payload, onFailure = { submitting = false }) { result ->
                            saveWrittenDraft = null
                            sessionHandler.removeCallbacks(flush)
                            offlineLibrary.remove(account, path)
                            val queued = result.optBoolean("queued_offline")
                            heading(if (queued) "Saved for sync" else "Submitted")
                            line(if (queued) "Your answers will submit when you reconnect."
                                else "Score: ${result.optString("auto_marked_score")} / ${result.optString("max_score")}")
                            val submissionId = result.optInt("submission_id")
                            if (!queued && submissionId > 0) secondaryButton("Save my marked script") {
                                exportScript("/student/submission/$submissionId/pdf", "${title}_marked_script.pdf")
                            }
                            secondaryButton("Back to modules") { showQuizModules() }
                        }
                    }
                }
            }
        }
    }

    private fun speakFun(value: String) {
        if (funMuted) return
        speech?.apply { language = Locale.ENGLISH; speak(value, TextToSpeech.QUEUE_FLUSH, null, "fun_feedback") }
    }

    private fun funAction(container: LinearLayout, label: String, primary: Boolean = false, action: () -> Unit) {
        container.addView(Button(this).apply {
            text = label; textSize = 14f; isAllCaps = false; setTextColor(if (primary) baseBlue else ink)
            background = shape(if (primary) cyan else panel, 15, if (primary) null else stroke)
            backgroundTintList = null; setOnClickListener { action() }
        }, margin(8, 0))
    }

    private fun remoteImage(raw: String, container: LinearLayout, heightLimit: Int = 360, label: String = "Question illustration") {
        if (raw.isBlank() || raw == "null") return
        val address = if (raw.startsWith("/")) base + raw else raw
        if (!address.startsWith("https://")) return
        val version = screenVersion
        val image = ImageView(this).apply { adjustViewBounds = true; maxHeight = dp(heightLimit); scaleType = ImageView.ScaleType.FIT_CENTER; contentDescription = label }
        container.addView(image, margin(14, 4))
        thread {
            runCatching {
                val connection = URL(address).openConnection().apply { connectTimeout = 12000; readTimeout = 12000 }
                connection.getInputStream().use { BitmapFactory.decodeStream(it) }
            }.getOrNull()?.let { bitmap -> runOnUiThread { if (screenVersion == version) image.setImageBitmap(bitmap) } }
        }
    }

    private fun saveFunDraft(index: Int) {
        val quiz = funQuiz ?: return
        val id = quiz.optInt("quiz_id")
        val answers = JSONArray()
        funAnswers.forEach { (qid, answer) -> answers.put(JSONObject().put("question_id", qid).put("answer", answer)) }
        val payload = JSONObject().put("answers", answers).put("current_question", index)
        val currentToken = token
        draftExecutor.execute {
            runCatching {
                val connection = (URL("$base/student/quiz/$id/draft").openConnection() as HttpURLConnection).apply {
                    requestMethod = "PUT"; connectTimeout = 12000; readTimeout = 12000; doOutput = true
                    setRequestProperty("X-Student-Token", currentToken); setRequestProperty("Content-Type", "application/json")
                }
                connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                connection.inputStream.close(); connection.disconnect()
            }
        }
    }

    private fun renderFunQuestion(index: Int, similar: Boolean = false, similarData: JSONObject? = null) {
        val quiz = funQuiz ?: return
        similarQuestionOpen = similar
        val questions = quiz.optJSONArray("questions") ?: JSONArray()
        if (index >= questions.length()) { showFunFinish(); return }
        val question = questions.optJSONObject(index) ?: return
        funIndex = index
        heading(quiz.optString("title", "Fun Quiz"))
        val level = quiz.optString("fun_level", "starter").replaceFirstChar { it.uppercase() }
        val intro = card().apply { background = gradient() }
        intro.addView(text("✦  FUN QUIZ  /  $level", 12f, cyan, true))
        intro.addView(text(if (similar) "Try a similar question" else "Question ${index + 1} of ${questions.length()}", 22f, ink, true), margin(8, 4))
        val progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = questions.length(); this.progress = index + 1; progressTintList = android.content.res.ColorStateList.valueOf(cyan)
            progressBackgroundTintList = android.content.res.ColorStateList.valueOf(stroke)
        }
        intro.addView(progress, margin(12, 0))
        val readingTitle = question.optString("reading_title")
        val readingText = question.optString("reading_text")
        if (!similar && (readingTitle.isNotBlank() || readingText.isNotBlank() || question.optString("reading_image_url").isNotBlank())) {
            val reading = card()
            reading.addView(text(readingTitle.ifBlank { "Read before you answer" }, 17f, violet, true))
            if (readingText.isNotBlank()) reading.addView(text(readingText, 15f, ink), margin(10, 0))
            remoteImage(question.optString("reading_image_url"), reading)
        }
        val stage = card()
        stage.addView(text(if (similar) similarData?.optString("similar_question") ?: "" else question.optString("question"), 21f, ink, true))
        if (!similar) remoteImage(question.optString("image_url"), stage)
        val options = if (similar) similarData?.optJSONArray("similar_options") ?: JSONArray() else question.optJSONArray("options") ?: JSONArray()
        val answer: () -> String
        if (question.optString("type") == "mcq") {
            val group = RadioGroup(this)
            for (j in 0 until options.length()) {
                val value = options.optString(j)
                group.addView(RadioButton(this).apply {
                    text = value; id = View.generateViewId(); setTextColor(ink); textSize = 16f
                    buttonTintList = android.content.res.ColorStateList.valueOf(cyan)
                    setPadding(dp(12), dp(12), dp(12), dp(12)); background = shape(panel, 12, stroke)
                    val saved = funAnswers[question.optInt("question_id")]
                    if (!similar && saved == value) isChecked = true
                }, margin(8, 0))
            }
            stage.addView(group, margin(14, 0))
            answer = { group.findViewById<RadioButton>(group.checkedRadioButtonId)?.text?.toString() ?: "" }
        } else {
            val input = EditText(this).apply {
                hint = "Type your answer"; setHintTextColor(muted); setTextColor(ink); textSize = 16f
                setSingleLine(true); setPadding(dp(16), dp(14), dp(16), dp(14)); background = shape(panel, 15, stroke)
                if (!similar) setText(funAnswers[question.optInt("question_id")] ?: "")
            }
            stage.addView(input, margin(14, 0))
            answer = { input.text.toString().trim() }
        }
        funFeedback = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        button("Check my answer") {
            val value = answer()
            if (value.isBlank()) { message("Choose or enter an answer first."); return@button }
            val qid = question.optInt("question_id")
            request("/student/fun-quiz/${quiz.optInt("quiz_id")}/question/$qid/check", "POST", JSONObject().put("answer", value).put("similar", similar)) { result ->
                if (!similar) { funAnswers[qid] = value; saveFunDraft(index) }
                val key = "$qid:$similar"
                if (result.optBoolean("correct")) {
                    funWrongAttempts.remove(key); speakFun(listOf("Good!", "Excellent!", "Brilliant!", "Well done!")[index % 4])
                    funFeedback?.removeAllViews()
                    funFeedback?.addView(text("✦  Correct!", 19f, cyan, true), margin(14, 2))
                    funFeedback?.let { funAction(it, if (index == questions.length() - 1) "Finish Fun Quiz" else "Next question", true) { renderFunQuestion(index + 1) } }
                } else {
                    val attempts = (funWrongAttempts[key] ?: 0) + 1; funWrongAttempts[key] = attempts
                    speakFun("Try again")
                    funFeedback?.removeAllViews()
                    funFeedback?.addView(text("Not quite yet. Try again or view the explanation.", 16f, Color.rgb(255, 197, 112)), margin(14, 4))
                    funFeedback?.let { area ->
                        funAction(area, "Try again") { renderFunQuestion(index, similar, similarData) }
                        funAction(area, "View correct answer") { revealFunAnswer(quiz, question, index, similar) }
                        if (attempts >= 2) funAction(area, "Continue") { renderFunQuestion(index + 1) }
                    }
                }
            }
        }
        body.addView(funFeedback)
        secondaryButton(if (funMuted) "Turn sound on" else "Turn sound off") {
            funMuted = !funMuted; renderFunQuestion(index, similar, similarData)
        }
        secondaryButton("Pause and continue later") { saveFunDraft(index); showQuizModules() }
        if (!similar) saveFunDraft(index)
    }

    private fun revealFunAnswer(quiz: JSONObject, question: JSONObject, index: Int, similar: Boolean) {
        val qid = question.optInt("question_id")
        val suffix = if (similar) "?similar=true" else ""
        request("/student/fun-quiz/${quiz.optInt("quiz_id")}/question/$qid/answer$suffix") { detail ->
            funFeedback?.removeAllViews()
            val area = funFeedback ?: return@request
            area.addView(text("Correct answer: ${detail.optString("correct_answer")}", 17f, cyan, true), margin(16, 4))
            area.addView(text(detail.optString("explanation"), 15f, ink), margin(4, 8))
            if (detail.optBoolean("has_similar")) funAction(area, "Try a similar question", true) { renderFunQuestion(index, true, detail) }
            funAction(area, "Continue") { renderFunQuestion(index + 1) }
        }
    }

    private fun showFunFinish() {
        val quiz = funQuiz ?: return
        heading("Fun Quiz complete")
        emptyState("✦", "Great work!", "You have reached the end of this level. Submit to save your result.")
        button("Submit my result") {
            AlertDialog.Builder(this).setTitle("Submit Fun Quiz?").setMessage("Your answers will be sent for marking.")
                .setNegativeButton("Keep reviewing", null).setPositiveButton("Submit") { _, _ ->
                    request("/quiz/${quiz.optInt("quiz_id")}/submit", "POST", submission((0 until (quiz.optJSONArray("questions")?.length() ?: 0)).mapNotNull { i ->
                        val qid = quiz.optJSONArray("questions")?.optJSONObject(i)?.optInt("question_id") ?: return@mapNotNull null
                        qid to { funAnswers[qid] ?: "" }
                    })) { result ->
                        heading("Result saved")
                        emptyState("✦", "${result.optString("auto_marked_score")} / ${result.optString("max_score")}", "Well done for completing this Fun Quiz level!")
                        button("Back to quizzes") { showQuizModules() }
                        val id = quiz.optInt("quiz_id")
                        draftExecutor.execute { runCatching { (URL("$base/student/quiz/$id/draft").openConnection() as HttpURLConnection).apply { requestMethod = "DELETE"; setRequestProperty(chatTokenHeader(), token) }.inputStream.close() } }
                    }
                }.show()
        }
        secondaryButton("Back to quizzes") { saveFunDraft(funIndex); showQuizModules() }
    }

    private fun showLessons() {
        enterRoute("lessons") { showLessons() }
        heading("Video lessons")
        if (offlineSession) {
            if (activeModule.isBlank()) line("Open a module online first to save its lessons.")
            else showLessonList(activeModule)
            return
        }
        request("/student/lesson-modules") { data ->
            data.optJSONArray("items").objects().forEach { module ->
                val code = module.optString("module_code")
                val name = if (module.optBoolean("is_app_guide")) "Arounus guide" else module.optString("module_name", code)
                featureCard("?", name, module.optInt("lesson_count").toString() + " lessons") {
                    showModuleContent(code, section = "Video lessons", moduleName = name)
                }
            }
        }
        if (hasValidatedInternet()) request("/student/lessons") { data ->
            updateContentSnapshot("lessons", lessonFingerprints(data.optJSONArray("items")), viewed = true)
        }
    }
    private fun showLessonList(code: String, tutorId: Int? = null) {
        if (code == "AROUNUS" && !offlineSession) secondaryButton("Read the Arounus guide") {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$base/learning/guide")))
        }
        request("/student/lessons?module_code=${Uri.encode(code)}") { data ->
            val items = data.optJSONArray("items").objects().filter { tutorId == null || it.optInt("lecturer_id") == tutorId }
            if (items.isEmpty()) emptyState("▶", "No lessons yet", "Videos will appear here when a tutor publishes them.")
            if (tutorId == null && code != "AROUNUS" && !offlineSession && items.map { it.optInt("lecturer_id") }.distinct().size > 1) {
                secondaryButton("Filter by tutor") {
                    learnerFetch("/student/module-tutors/${Uri.encode(code)}") { value ->
                        val tutors = value?.optJSONArray("items").objects()
                        if (tutors.isEmpty()) message("The tutor list is unavailable.") else {
                            AlertDialog.Builder(this).setTitle("Filter lessons by tutor")
                                .setItems(tutors.map { it.optString("full_name") }.toTypedArray()) { _, index ->
                                    val tutor = tutors[index]
                                    showModuleContent(code, tutor.optInt("id"), tutor.optString("full_name"), "Video lessons")
                                }.show()
                        }
                    }
                }
            }
            items.groupBy { it.optString("topic").ifBlank { "Lessons" } }.forEach { (topic, videos) ->
                body.addView(text(topic, 18f, violet, true), margin(14, 3))
                videos.forEach { item ->
                    val result = if (item.optBoolean("completed")) {
                        "${item.optString("total_score")} / ${item.optString("max_score")}" +
                            if (item.optBoolean("fully_marked")) " · Marked" else " · Awaiting marking"
                    } else "Watch lesson"
                    featureCard("▶", item.optString("title"), result) { showLesson(item.optInt("id")) }
                }
            }
        }
    }

    private fun showLesson(id: Int) {
        enterRoute("lesson:$id") { showLesson(id) }
        heading("Lesson")
        request("/student/lesson/$id") { lesson ->
            if (!offlineSession) activateModule(lesson.optString("module_code", activeModule))
            heading(lesson.optString("title", "Lesson"))
            line(lesson.optString("description"))
            val lessonsPlayer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            body.addView(lessonsPlayer)
            val url = lesson.optString("video_url")
            val savedVideo = File(filesDir, "offline_videos/${studentNumber()}/${lesson.optString("module_code").replace(Regex("[^A-Za-z0-9_-]"), "")}/$id.mp4")
            val viewCounted = AtomicBoolean(false)
            val version = screenVersion
            fun showPlayer(address: Uri) {
                activeLessonPlayer?.stopPlayback()
                lessonsPlayer.removeAllViews()
                val video = VideoView(this).apply {
                    layoutParams = LinearLayout.LayoutParams(-1, dp(280))
                    setMediaController(MediaController(this@MainActivity))
                    setOnErrorListener { _, _, _ -> message("This video could not play."); true }
                }
                activeLessonPlayer = video
                lessonsPlayer.addView(video)
                fun heartbeat() {
                    if (screenVersion != version || activeLessonPlayer !== video) return
                    if (chatForeground && !offlineSession && token.isNotBlank() && video.isPlaying) {
                        val counted = viewCounted.getAndSet(true)
                        thread {
                            val path = "/student/lessons/$id/view" + if (counted) "?heartbeat=true" else ""
                            if (runCatching { rawFetch(path, "POST") }.getOrNull() == null && !counted) viewCounted.set(false)
                        }
                    }
                    sessionHandler.postDelayed({ heartbeat() }, 60000)
                }
                video.setOnPreparedListener { video.start(); sessionHandler.postDelayed({ heartbeat() }, 750) }
                video.setVideoURI(address)
            }
            val address = if (url.startsWith("/")) base + url else url
            if (savedVideo.isFile) showPlayer(Uri.fromFile(savedVideo))
            else if (address.startsWith("https://") && !offlineSession) showPlayer(Uri.parse(address))
            else line(if (offlineSession) "This lesson's video is not saved on this device." else "No video available for this lesson.")
            if (lesson.optBoolean("premium_available") && !offlineSession) {
                secondaryButton("Watch premium video") {
                    request("/media/premium/lesson/$id") { premium ->
                        val premiumUrl = premium.optString("url")
                        if (premiumUrl.startsWith("https://")) showPlayer(Uri.parse(premiumUrl))
                        else message("Premium video is unavailable right now.")
                    }
                }
            }
            val questions = lesson.optJSONArray("questions") ?: JSONArray()
            if (questions.length() > 0) {
                val answers = showQuestions(questions)
                button("Submit lesson answers") {
                    request("/lesson/$id/submit", "POST", submission(answers)) { result ->
                        heading(if (result.optBoolean("queued_offline")) "Saved for sync" else "Lesson submitted")
                        line(if (result.optBoolean("queued_offline")) "Your answers will submit when you sign in online again." else "Score: ${result.optString("auto_marked_score")} / ${result.optString("max_score")}")
                        button("Back to lessons") { showLessons() }
                    }
                }
            }
            if (!offlineSession) {
                secondaryButton("My lesson result") { showLessonResult(id, lesson.optString("title", "Lesson")) }
                secondaryButton("Lesson notes PDF") { exportScript("/lesson/$id/script/pdf", "${lesson.optString("title")}_notes.pdf") }
                secondaryButton("Class discussion") { showLessonDiscussion(id) }
            }
            secondaryButton("Back to lessons") { showLessons() }
        }
    }

    private fun showLessonResult(id: Int, title: String) {
        enterRoute("lesson-result:$id") { showLessonResult(id, title) }
        heading("My lesson result")
        request("/lesson/$id/my-submission?student_id=${Uri.encode(studentNumber())}") { result ->
            if (!result.optBoolean("submitted")) {
                emptyState("✓", "No submission yet", "Submit the lesson answers to see your result here.")
            } else {
                resultCard(title, result)
                result.optJSONArray("answers").objects().forEachIndexed { index, answer ->
                    val row = card()
                    row.addView(text("${index+1}. ${answer.optString("question")}", 16f, ink, true))
                    row.addView(text(answer.optString("answer_text").ifBlank { "No answer submitted" }, 15f, muted), margin(5, 0))
                    val score = if (answer.optBoolean("marked")) "${answer.optString("awarded_marks")} / ${answer.optString("max_marks")}" else "Awaiting marking"
                    row.addView(text(score, 14f, chatLime, true), margin(5, 0))
                }
                val submission = result.optInt("submission_id")
                if (submission > 0) secondaryButton("Save marked lesson script") {
                    exportScript("/student/lesson/submission/$submission/pdf", "${title}_marked_script.pdf")
                }
            }
            secondaryButton("Back to lesson") { showLesson(id) }
        }
    }

    private fun showLessonDiscussion(lessonId: Int) {
        enterRoute("lesson-discussion:$lessonId") { showLessonDiscussion(lessonId) }
        heading("Class discussion")
        line("Comments can be read by people who open this lesson.")
        secondaryButton("Write a comment") { writeLessonComment(lessonId) }
        request("/lesson/$lessonId/comments") { data ->
            val comments = data.optJSONArray("items").objects()
            if (comments.isEmpty()) line("No comments yet.")
            val pending = java.util.ArrayDeque<Pair<JSONObject, Int>>()
            comments.asReversed().forEach { pending.addFirst(it to 0) }
            while (pending.isNotEmpty()) {
                val (comment, depth) = pending.removeFirst()
                val row = card()
                val layout = row.layoutParams as LinearLayout.LayoutParams
                layout.marginStart = dp(minOf(depth, 3) * 12)
                row.layoutParams = layout
                val author = comment.optString("author_name", "Learner")
                row.addView(text(author + if (comment.optBoolean("is_lecturer")) " · Tutor" else "", 16f, ink, true))
                if (comment.optBoolean("is_pinned")) row.addView(text("Pinned", 13f, chatLime))
                row.addView(text(comment.optString("comment_text"), 15f, ink), margin(5, 0))
                val date = learnerDate(comment.optString("created_at"))
                if (date.isNotEmpty()) row.addView(text(date, 12f, muted), margin(5, 0))
                val commentId = comment.optInt("id")
                if (commentId > 0) {
                    funAction(row, "Reply") { writeLessonComment(lessonId, commentId) }
                    if (comment.optBoolean("is_author")) funAction(row, "Delete my comment") {
                        AlertDialog.Builder(this).setTitle("Delete this comment?")
                            .setMessage("Replies in this thread will also be removed.")
                            .setNegativeButton("Cancel", null)
                            .setPositiveButton("Delete") { _, _ ->
                                request("/lesson/comments/$commentId", "DELETE") { showLessonDiscussion(lessonId) }
                            }.show()
                    }
                }
                comment.optJSONArray("replies").objects().asReversed().forEach { pending.addFirst(it to depth + 1) }
            }
        }
    }

    private fun writeLessonComment(lessonId: Int, parent: Int? = null) {
        val entry = EditText(this).apply {
            hint = "Write a comment"
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE
            filters = arrayOf(android.text.InputFilter.LengthFilter(1500))
            minLines = 3
        }
        val anonymous = CheckBox(this).apply { text = "Post anonymously" }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(12), dp(16), 0)
            addView(entry); addView(anonymous)
        }
        val prompt = AlertDialog.Builder(this).setTitle(if (parent == null) "New comment" else "Reply to comment")
            .setView(box).setNegativeButton("Cancel", null).setPositiveButton("Post", null).create()
        prompt.show()
        prompt.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener { button ->
            val value = entry.text.toString().trim()
            if (value.isEmpty()) { entry.error = "Enter a comment"; return@setOnClickListener }
            button.isEnabled = false
            val data = JSONObject().put("comment_text", value).put("is_anonymous", anonymous.isChecked)
            if (parent != null) data.put("parent_id", parent)
            request("/lesson/$lessonId/comments", "POST", data, onFailure = { button.isEnabled = true }) {
                prompt.dismiss(); showLessonDiscussion(lessonId)
            }
        }
    }

    private fun showQuestions(
        questions: JSONArray, saved: Map<Int, String> = emptyMap(), changed: () -> Unit = {}
    ): List<Pair<Int, () -> String>> {
        val answers = mutableListOf<Pair<Int, () -> String>>()
        questions.objects().forEachIndexed { index, question ->
            val qid = question.optInt("question_id")
            val panel = card()
            val marks = question.optInt("marks")
            if (marks > 0) panel.addView(text("Question ${index+1} · $marks ${if (marks == 1) "mark" else "marks"}", 13f, violet, true))
            val readingTitle = question.optString("reading_title")
            val readingText = question.optString("reading_text")
            if (readingTitle.isNotBlank()) panel.addView(text(readingTitle, 16f, chatLime, true), margin(4, 2))
            if (readingText.isNotBlank()) panel.addView(text(readingText, 15f, muted), margin(4, 5))
            remoteImage(question.optString("reading_image_url"), panel, 300, "Reading material")
            panel.addView(text(question.optString("question"), 17f, ink, true), margin(4, 5))
            remoteImage(question.optString("image_url"), panel)
            if (question.optString("type") == "mcq") {
                val group = RadioGroup(this)
                val options = question.optJSONArray("options") ?: JSONArray()
                for (j in 0 until options.length()) group.addView(RadioButton(this).apply {
                    text = options.optString(j)
                    id = View.generateViewId()
                    isChecked = text.toString() == saved[qid]
                    setTextColor(ink)
                    textSize = 15f
                    minimumHeight = dp(44)
                    buttonTintList = android.content.res.ColorStateList.valueOf(cyan)
                })
                panel.addView(group)
                group.setOnCheckedChangeListener { _, _ -> changed() }
                answers.add(qid to { group.findViewById<RadioButton>(group.checkedRadioButtonId)?.text?.toString() ?: "" })
            } else {
                val input = EditText(this).apply {
                    hint = "Your answer"
                    setTextColor(ink); setHintTextColor(muted); textSize = 16f
                    inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE
                    minLines = if (question.optString("type") == "long") 3 else 1
                    setPadding(dp(12), dp(10), dp(12), dp(10))
                    background = shape(baseBlue, 13, stroke)
                    setText(saved[qid].orEmpty())
                    addTextChangedListener(object : TextWatcher {
                        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
                        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = changed()
                        override fun afterTextChanged(s: Editable?) = Unit
                    })
                }
                panel.addView(input, margin(7, 0))
                val math = text("Math symbols", 14f, cyan, true).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    minimumHeight = dp(44)
                    isFocusable = true
                    setOnClickListener {
                        val choices = arrayOf("×", "÷", "±", "≠", "≤", "≥", "π", "√", "²", "³", "θ", "°", "∑", "∞", "∫")
                        AlertDialog.Builder(this@MainActivity).setTitle("Insert a symbol").setItems(choices) { _, choice ->
                            val start = minOf(input.selectionStart, input.selectionEnd).coerceAtLeast(0)
                            val end = maxOf(input.selectionStart, input.selectionEnd).coerceAtLeast(start)
                            input.text.replace(start, end, choices[choice])
                        }.show()
                    }
                }
                panel.addView(math)
                answers.add(qid to { input.text.toString().trim() })
            }
        }
        return answers
    }

    private fun submission(answers: List<Pair<Int, () -> String>>): JSONObject {
        val profile = getSharedPreferences("student", MODE_PRIVATE)
        val answerArray = JSONArray()
        answers.forEach { (qid, value) -> answerArray.put(JSONObject().put("question_id", qid).put("answer", value())) }
        return JSONObject().put("student_id", profile.getString("student_number", ""))
            .put("student_name", profile.getString("full_name", "")).put("answers", answerArray)
    }

    private val chatSurface = Color.rgb(248, 250, 253)
    private val chatLine = Color.rgb(224, 232, 241)
    private val chatLime = Color.rgb(202, 244, 224)
    private val chatDark = Color.rgb(24, 34, 57)
    private val chatMuted = Color.rgb(100, 116, 139)

    private fun chatAction(label: String, size: Float, action: () -> Unit): TextView =
        text(label, size, chatDark, true).apply {
            gravity = Gravity.CENTER
            minHeight = dp(48)
            setPadding(dp(12), 0, dp(12), 0)
            background = android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf(Color.argb(40, 36, 26, 60)),
                shape(chatLime, 16), null
            )
            isFocusable = true
            setOnClickListener { action() }
        }

    private fun chatShortcut(label: String, group: Boolean, action: () -> Unit): LinearLayout =
        LinearLayout(this).apply {
            val tint = if (group) Color.rgb(106, 76, 181) else Color.rgb(8, 124, 113)
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            minimumHeight = dp(44)
            setPadding(dp(10), dp(8), dp(10), dp(8))
            background = android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf(Color.argb(30, 106, 76, 181)),
                shape(if (group) Color.rgb(245, 241, 252) else Color.rgb(235, 250, 244), 23), null
            )
            val glyph = object : View(this@MainActivity) {
                private val pen = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                    color = tint; strokeWidth = 1.8f; strokeCap = android.graphics.Paint.Cap.ROUND
                    strokeJoin = android.graphics.Paint.Join.ROUND; style = android.graphics.Paint.Style.STROKE
                }
                override fun onDraw(canvas: android.graphics.Canvas) {
                    super.onDraw(canvas)
                    canvas.save()
                    canvas.scale(width / 24f, height / 24f)
                    if (group) {
                        canvas.drawCircle(9f, 8f, 3f, pen)
                        canvas.drawCircle(17f, 9f, 2.4f, pen)
                        canvas.drawRoundRect(3.5f, 13f, 14.5f, 20f, 3f, 3f, pen)
                        canvas.drawArc(13f, 13.5f, 22f, 20f, -90f, 180f, false, pen)
                    } else {
                        canvas.drawRoundRect(3.5f, 4f, 20.5f, 18f, 3f, 3f, pen)
                        canvas.drawLine(8f, 18f, 5f, 21f, pen)
                        canvas.drawLine(12f, 7.5f, 12f, 14.5f, pen)
                        canvas.drawLine(8.5f, 11f, 15.5f, 11f, pen)
                    }
                    canvas.restore()
                }
            }.apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }
            addView(glyph, LinearLayout.LayoutParams(dp(18), dp(18)))
            addView(text(label, 14f, tint, true).apply {
                gravity = Gravity.CENTER
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(-2, -2).apply { leftMargin = dp(7) })
            contentDescription = label
            isFocusable = true
            setOnClickListener { action() }
        }

    private fun chatRow(action: () -> Unit): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(70)
        setPadding(dp(11), dp(10), dp(11), dp(10))
        background = android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(Color.argb(50, 180, 154, 255)),
            shape(chatSurface, 18, chatLine), null
        )
        isFocusable = true
        setOnClickListener { action() }
    }

    private fun showMessages() {
        enterRoute("messages") { showMessages() }
        heading("Chats")
        val connect = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(92)
            setPadding(dp(18), dp(17), dp(18), dp(17))
            background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                intArrayOf(Color.rgb(106, 67, 185), Color.rgb(44, 93, 135))).apply { cornerRadius = dp(20).toFloat() }
        }
        connect.addView(text("Connect", 23f, Color.WHITE, true))
        body.addView(connect, margin(3, 10))
        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        actions.addView(chatShortcut("New chat", false) { showContacts() },
            LinearLayout.LayoutParams(0, -2, 1f).apply { rightMargin = dp(4) })
        actions.addView(chatShortcut("Group chats", true) { showChatGroups() },
            LinearLayout.LayoutParams(0, -2, 1f).apply { leftMargin = dp(4) })
        body.addView(actions, margin(0, 4))
        val filter = field("Search names or module codes").apply {
            background = shape(chatSurface, 15, chatLine)
            minHeight = dp(48)
            setPadding(dp(14), dp(10), dp(14), dp(10))
        }
        searchIcon.visibility = View.VISIBLE
        searchIcon.contentDescription = "Search chats"
        searchIcon.setOnClickListener {
            filter.requestFocus()
            (getSystemService(INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager)
                .showSoftInput(filter, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT)
        }
        val unreadFilter = CheckBox(this).apply {
            text = "Unread only"; setTextColor(ink); minHeight = dp(44)
            buttonTintList = android.content.res.ColorStateList.valueOf(chatLime)
        }
        val preferences = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
        }
        preferences.addView(unreadFilter, LinearLayout.LayoutParams(0, -2, 1f))
        preferences.addView(text("\u2726  Study buddy", 13f, violet, true).apply {
            gravity = Gravity.CENTER
            minHeight = dp(44)
            setPadding(dp(10), 0, dp(10), 0)
            contentDescription = "Module robot and live sessions"
            isFocusable = true
            setOnClickListener { showModuleRobot() }
        }, LinearLayout.LayoutParams(-2, -2))
        body.addView(preferences, margin(1, 0))
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        body.addView(list, margin(10, 0))
        var items = emptyList<JSONObject>()
        var people = emptyList<JSONObject>()
        var groups = emptyList<JSONObject>()
        val pins = mutableSetOf<String>()
        var pinsReady = false
        var pinRevision = 0
        val pinBusy = mutableSetOf<String>()
        var loadingChats = true
        var loadingPeople = true
        var directoryFailed = false
        fun personKey(type: String, id: Int) = "$type:$id"
        fun roleLabel(type: String) = when (type) {
            "lecturer" -> "Tutor"
            "student" -> "Learner"
            "admin" -> "Arounus support"
            "group" -> "Group chat"
            else -> "Contact"
        }
        data class ConnectRow(val type: String, val id: Int, val name: String,
            val modules: List<String>? = null, val anonymousId: Int? = null,
            val latest: String = "", val preview: String = "", val unread: Int = 0,
            val groupAdmin: Boolean = false) {
            val key get() = if (anonymousId == null) "$type:$id" else "$type:anonymous:$anonymousId"
            val canPin get() = anonymousId == null && (id > 0 || type == "admin") &&
                type in setOf("student", "lecturer", "admin", "landlord", "group")
        }
        fun render() {
            val query = filter.text.toString().trim()
            list.removeAllViews()
            val directory = people.associateBy { personKey(it.optString("type"), it.optInt("id")) }
            val contacts = linkedMapOf<String, ConnectRow>()
            var shown = 0
            for (item in items) {
                val type = item.optString("peer_type")
                val id = item.optInt("peer_id")
                val anonymousId = if (type != "admin" && item.isNull("peer_id")) item.optInt("id") else null
                val key = if (anonymousId == null) personKey(type, id) else "$type:anonymous:$anonymousId"
                val person = if (anonymousId == null) directory[key] else null
                val modules = person?.let { registeredModuleCodes(it) }
                val name = person?.optString("full_name")?.takeIf { it.isNotBlank() } ?: item.optString("peer_name", "Conversation")
                val candidate = ConnectRow(type, id, name, modules, anonymousId, item.optString("created_at"),
                    (if (item.optBoolean("is_outgoing")) "You: " else "") + item.optString("content"), item.optInt("unread_count"))
                val existing = contacts[key]
                if (existing == null || learnerTimestamp(candidate.latest) > learnerTimestamp(existing.latest)) contacts[key] = candidate
            }
            contacts.putIfAbsent(personKey("admin", 0), ConnectRow("admin", 0, "Arounus Admin", preview = "Learning support and account help"))
            for (person in people) {
                val type = person.optString("type")
                val id = person.optInt("id")
                if (id <= 0 || type !in setOf("student", "lecturer")) continue
                contacts.putIfAbsent(personKey(type, id), ConnectRow(type, id,
                    person.optString("full_name", "Arounus member"), registeredModuleCodes(person), preview = roleLabel(type)))
            }
            for (group in groups) {
                val id = group.optInt("id")
                if (id <= 0) continue
                contacts[personKey("group", id)] = ConnectRow("group", id, group.optString("name", "Group chat"),
                    listOf(group.optString("module_code")).filter { it.isNotBlank() },
                    latest = group.optString("latest_created_at"), preview = group.optString("latest_message").ifBlank { "${group.optInt("member_count")} members" },
                    groupAdmin = group.optBoolean("is_admin"))
            }
            val ordered = contacts.values.sortedWith(compareByDescending<ConnectRow> { it.canPin && it.key in pins }
                .thenByDescending { learnerTimestamp(it.latest) }.thenBy { it.name.lowercase(Locale.ROOT) })
            var section = ""
            for (contact in ordered) {
                val name = contact.name
                val unread = contact.unread
                if (unreadFilter.isChecked && unread == 0) continue
                if (!learnerSearchMatches(query, name, contact.type, roleLabel(contact.type), contact.preview, contact.modules.orEmpty().joinToString(" "))) continue
                val nextSection = when {
                    contact.canPin && contact.key in pins -> "PINNED"
                    contact.latest.isNotBlank() -> "RECENT"
                    else -> "PEOPLE AND GROUPS"
                }
                if (nextSection != section) {
                    section = nextSection
                    list.addView(text(section, 11f, chatMuted, true).apply {
                        setPadding(dp(5), dp(6), 0, dp(7))
                    })
                }
                val row = chatRow {
                    if (contact.type == "group") showGroupThread(contact.id, name)
                    else showConversation(contact.type, contact.id, name, contact.anonymousId, contact.modules)
                }
                row.addView(chatAvatar(name), LinearLayout.LayoutParams(dp(52), dp(52)))
                val copy = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(13), 0, dp(8), 0) }
                copy.addView(text(name, 16f, ink, true).apply {
                    maxLines = 1
                    ellipsize = android.text.TextUtils.TruncateAt.END
                })
                copy.addView(text(contact.preview.ifBlank { roleLabel(contact.type) }, 14f, muted).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }, margin(5, 0))
                row.addView(copy, LinearLayout.LayoutParams(0, -2, 1f))
                val meta = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.END }
                if (contact.latest.isNotBlank()) meta.addView(text(contact.latest.take(10), 11f, chatMuted))
                if (unread > 0) meta.addView(text("$unread", 12f, chatDark, true).apply {
                    gravity = Gravity.CENTER
                    minWidth = dp(26)
                    setPadding(dp(5), 0, dp(5), 0)
                    background = shape(chatLime, 16)
                    contentDescription = "$unread unread messages"
                }, LinearLayout.LayoutParams(-2, dp(26)).apply { topMargin = dp(5) })
                row.addView(meta)
                if (pinsReady && contact.canPin) {
                    val pinned = contact.key in pins
                    val pin = text(if (pinned) "Unpin" else "Pin", 12f, if (pinned) chatDark else chatMuted, true).apply {
                        gravity = Gravity.CENTER
                        minHeight = dp(44)
                        minWidth = dp(48)
                        background = shape(if (pinned) chatLime else chatSurface, 12, chatLine)
                        contentDescription = "${if (pinned) "Unpin" else "Pin"} $name"
                        isEnabled = contact.key !in pinBusy
                        isFocusable = true
                        setOnClickListener {
                            if (!pinBusy.add(contact.key)) return@setOnClickListener
                            pinRevision++
                            render()
                            request("/${chatRolePath()}/chat-pins", "PUT", JSONObject()
                                .put("peer_type", contact.type).put("peer_id", contact.id).put("pinned", !pinned),
                                onFailure = { pinBusy.remove(contact.key); pinRevision++; render() }) {
                                if (pinned) pins.remove(contact.key) else pins.add(contact.key)
                                pinBusy.remove(contact.key); pinRevision++; render()
                            }
                        }
                    }
                    row.addView(pin, LinearLayout.LayoutParams(-2, dp(44)).apply { leftMargin = dp(8) })
                }
                list.addView(row, margin(0, 7))
                shown++
            }
            if (loadingChats || (loadingPeople && !unreadFilter.isChecked)) {
                list.addView(text(if (unreadFilter.isChecked) "Loading chats…" else "Loading registered people…", 14f, muted).apply { gravity = Gravity.CENTER; setPadding(dp(16), dp(20), dp(16), dp(20)) })
            } else if (shown == 0) {
                list.addView(text(when {
                    unreadFilter.isChecked && query.isBlank() -> "You're all caught up."
                    query.isNotBlank() -> "No people or chats match your search."
                    else -> "No registered people found."
                }, 15f, muted).apply { gravity = Gravity.CENTER; setPadding(dp(18), dp(30), dp(18), dp(24)) })
            }
            if (directoryFailed && !unreadFilter.isChecked) {
                list.addView(text("Could not load registered people. Reopen Chats to retry.", 14f, muted).apply { setPadding(dp(12), dp(8), dp(12), dp(16)) })
            }
        }
        filter.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = render()
            override fun afterTextChanged(s: Editable?) = Unit
        })
        unreadFilter.setOnCheckedChangeListener { _, _ -> render() }
        render()
        request("/${chatRolePath()}/messages?summary=true", onFailure = { loadingChats = false; render() }) { data ->
            items = data.optJSONArray("items").objects()
            loadingChats = false
            updateUnreadMessageBadge(items.sumOf { it.optInt("unread_count") })
            updateNavigation()
            render()
        }
        request("/${chatRolePath()}/message-people", onFailure = { loadingPeople = false; directoryFailed = true; render() }) { data ->
            people = data.optJSONArray("items").objects()
            loadingPeople = false
            render()
        }
        request("/${chatRolePath()}/chat-groups") { data ->
            groups = data.optJSONArray("items").objects()
            render()
        }
        val version = screenVersion
        val role = chatRolePath()
        fun applyPinData(data: JSONObject) {
            pins.clear()
            pins.addAll(data.optJSONArray("items").objects().map { personKey(it.optString("peer_type"), it.optInt("peer_id")) })
            pinsReady = true
        }
        request("/$role/chat-pins") { data -> applyPinData(data); render() }
        var inboxRevision = ""
        var directoryRefreshAt = System.currentTimeMillis()
        fun refreshConnections() {
            if (version != screenVersion || isDestroyed) return
            if (!chatForeground || offlineSession || token.isBlank()) {
                sessionHandler.postDelayed({ refreshConnections() }, 2500)
                return
            }
            val revision = pinRevision
            val checkDirectory = System.currentTimeMillis() - directoryRefreshAt >= 30000L
            val requestedRevision = inboxRevision
            thread {
                runCatching { refreshSessionIfNeeded() }
                val sync = runCatching { rawFetch("/$role/messages/sync?summary=true&revision=${Uri.encode(requestedRevision)}")?.let { JSONObject(it) } }.getOrNull()
                val summaries = sync?.takeIf { it.optBoolean("changed") }?.optJSONArray("items")?.objects()
                val directory = if (checkDirectory) runCatching { rawFetch("/$role/message-people")?.let { JSONArray(it).objects() } }.getOrNull() else null
                val freshGroups = if (checkDirectory) runCatching { rawFetch("/$role/chat-groups")?.let { JSONObject(it).optJSONArray("items").objects() } }.getOrNull() else null
                val freshPins = if (checkDirectory) runCatching { rawFetch("/$role/chat-pins")?.let { JSONObject(it) } }.getOrNull() else null
                runOnUiThread {
                    if (version != screenVersion || isDestroyed) return@runOnUiThread
                    sync?.let { inboxRevision = it.optString("revision") }
                    if (checkDirectory) directoryRefreshAt = System.currentTimeMillis()
                    summaries?.let { items = it; loadingChats = false; updateUnreadMessageBadge(items.sumOf { row -> row.optInt("unread_count") }); updateNavigation() }
                    directory?.let { people = it; loadingPeople = false; directoryFailed = false }
                    freshGroups?.let { groups = it }
                    if (freshPins != null && revision == pinRevision && pinBusy.isEmpty()) applyPinData(freshPins)
                    if (summaries != null || directory != null || freshGroups != null || freshPins != null) render()
                    sessionHandler.postDelayed({ refreshConnections() }, 2500)
                }
                sync?.let { acknowledgeChatDelivery(role, it) }
            }
        }
        sessionHandler.postDelayed({ refreshConnections() }, 1000)
    }

    private fun registeredModuleCodes(person: JSONObject?): List<String> {
        val codes = person?.optJSONArray("module_codes") ?: return emptyList()
        return (0 until codes.length()).mapNotNull { index ->
            (codes.opt(index) as? String)?.trim()?.takeIf { it.isNotEmpty() }
        }.distinct()
    }

    private fun chatAvatar(name: String): TextView {
        val initials = name.trim().split(Regex("\\s+")).take(2).mapNotNull { it.firstOrNull() }
            .joinToString("").uppercase(Locale.ROOT).ifEmpty { "?" }
        val fill = when (initials.sumOf { it.code } % 3) {
            0 -> Color.rgb(233, 223, 255)
            1 -> Color.rgb(220, 246, 235)
            else -> Color.rgb(255, 227, 219)
        }
        return text(initials, 16f, chatDark, true).apply {
            gravity = Gravity.CENTER
            background = shape(fill, 17)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
    }

    private fun showContacts() {
        enterRoute("contacts") { showContacts() }
        heading("Find people")
        line("All active students and tutors. Search by name or module code; codes appear as chat status.")
        val search = field("Search names or module codes")
        val results = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        body.addView(results, margin(6, 0))
        var people = JSONArray()
        var loading = true
        fun render(queryText: String) {
            val query = queryText.trim()
            results.removeAllViews()
            if (learnerSearchMatches(query, "Arounus Admin", "Learning support")) {
                chatContact("Arounus Admin", "Learning support and account help", results) { showConversation("admin", 0, "Arounus Admin") }
            }
            val found = (0 until people.length()).mapNotNull { people.optJSONObject(it) }.filter { person ->
                learnerSearchMatches(query, person.optString("full_name"), person.optString("type"),
                    if (person.optString("type") == "lecturer") "Tutor" else "Learner", registeredModuleCodes(person).joinToString(" "))
            }
            if (loading) results.addView(text("Loading registered people…", 14f, muted).apply { setPadding(0, dp(16), 0, dp(10)) })
            else if (found.isEmpty() && results.childCount == 0) results.addView(text("No active accounts matched. Try another name or module code.", 14f, muted).apply { setPadding(0, dp(16), 0, dp(10)) })
            found.forEach { person ->
                val name = person.optString("full_name", "Arounus member")
                val kind = person.optString("type")
                val modules = registeredModuleCodes(person)
                val role = if (kind == "lecturer") "Tutor" else "Student"
                chatContact(name, role, results) { showConversation(kind, person.optInt("id"), name, moduleCodes = modules) }
            }
        }
        search.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = render(s?.toString().orEmpty())
            override fun afterTextChanged(s: Editable?) = Unit
        })
        render("")
        request("/${chatRolePath()}/message-people", onFailure = { loading = false; render(search.text.toString()) }) { data ->
            people = data.optJSONArray("items") ?: JSONArray()
            loading = false
            render(search.text.toString())
        }
    }

    private fun chatContact(name: String, detail: String, container: LinearLayout, action: () -> Unit) {
        val row = chatRow(action)
        row.addView(chatAvatar(name), LinearLayout.LayoutParams(dp(52), dp(52)))
        val copy = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(13), 0, 0, 0) }
        copy.addView(text(name, 17f, ink, true))
        copy.addView(text(detail, 13f, muted).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }, margin(4, 0))
        row.addView(copy, LinearLayout.LayoutParams(0, -2, 1f))
        container.addView(row, margin(0, 7))
    }

    private fun showChatGroups() {
        enterRoute("chat-groups") { showChatGroups() }
        heading("Group chats")
        button("Create group") { showGroupBuilder() }
        val groupList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        body.addView(groupList, margin(10, 0))
        var groups = emptyList<JSONObject>()
        var pinned = emptySet<Int>()
        var loaded = false
        fun renderGroups() {
            groupList.removeAllViews()
            if (!loaded) return
            if (groups.isEmpty()) groupList.addView(text("No groups yet", 16f, muted))
            for (group in groups.sortedWith(compareByDescending<JSONObject> { it.optInt("id") in pinned }
                .thenByDescending { learnerTimestamp(it.optString("latest_created_at")) }
                .thenBy { it.optString("name").lowercase(Locale.ROOT) })) {
                val id = group.optInt("id"); val name = group.optString("name", "Group chat")
                val detail = "${group.optInt("member_count")} members"
                chatContact(name, (if (id in pinned) "Pinned · " else "") + group.optString("latest_message").ifBlank { detail }, groupList) {
                    showGroupThread(id, name)
                }
            }
        }
        request("/${chatRolePath()}/chat-groups") { data ->
            groups = data.optJSONArray("items").objects(); loaded = true; renderGroups()
        }
        request("/${chatRolePath()}/chat-pins") { data ->
            pinned = data.optJSONArray("items").objects().filter { it.optString("peer_type") == "group" }.map { it.optInt("peer_id") }.toSet()
            renderGroups()
        }
    }

    private fun showGroupBuilder() {
        enterRoute("chat-group-create") { showGroupBuilder() }
        heading("Create group")
        val name = field("Group name")
        val moduleCode = field("Module code (optional)")
        val search = field("Search names or module codes")
        val results = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        body.addView(results, margin(4, 0))
        val chosen = linkedMapOf<String, JSONObject>()
        button("Search members") {
            val moduleFilter = moduleCode.text.toString().trim().uppercase(Locale.ROOT)
            val query = search.text.toString().trim().ifBlank { moduleFilter }
            if (query.length < 2) { message("Enter a name or module code to search."); return@button }
            results.removeAllViews()
            request("/${chatRolePath()}/message-people?q=${Uri.encode(query)}") { data ->
                val items = (data.optJSONArray("items") ?: JSONArray()).objects().filter { person ->
                    moduleFilter.isBlank() || registeredModuleCodes(person).any { it.equals(moduleFilter, ignoreCase = true) }
                }
                if (items.isEmpty()) results.addView(text("No registered students or tutors matched this search and module.", 14f, muted).apply { setPadding(0, dp(10), 0, dp(10)) })
                for (person in items) {
                    val key = person.optString("type") + ":" + person.optInt("id")
                    val check = CheckBox(this).apply {
                        text = person.optString("full_name") + " · " + person.optString("type")
                        setTextColor(ink); buttonTintList = android.content.res.ColorStateList.valueOf(cyan)
                        isChecked = chosen.containsKey(key)
                        setOnCheckedChangeListener { _, checked -> if (checked) chosen[key] = JSONObject().put("member_type", person.optString("type")).put("member_id", person.optInt("id")) else chosen.remove(key) }
                    }
                    results.addView(check)
                }
            }
        }
        button("Create group") {
            val cleanName = name.text.toString().trim()
            if (cleanName.isBlank()) { message("Enter a group name."); return@button }
            if (chosen.isEmpty()) { message("Search for and select at least one member."); return@button }
            val members = JSONArray(); chosen.values.forEach { members.put(it) }
            request("/${chatRolePath()}/chat-groups", "POST", JSONObject().put("name", cleanName).put("module_code", moduleCode.text.toString().trim()).put("members", members)) { showChatGroups() }
        }
    }

    private fun exitGroupConversation(groupId: Int) {
        chatDrafts.remove("group:$groupId")
        routeHistory.removeAll { it.key == "group:$groupId" || it.key == "group-settings:$groupId" || it.key == "messages" }
        val previousRestore = restoringRoute
        restoringRoute = true
        try { showMessages() } finally { restoringRoute = previousRestore }
    }

    private fun showGroupSettings(groupId: Int, groupName: String) {
        enterRoute("group-settings:$groupId") { showGroupSettings(groupId, groupName) }
        heading("Group settings")
        menuIcon.text = "<"; menuIcon.contentDescription = "Back to group chat"
        menuIcon.setOnClickListener { handleBack() }
        searchIcon.visibility = View.INVISIBLE
        bottomBar.visibility = View.GONE
        pageScroll.setBackgroundColor(Color.WHITE)
        val path = "/${chatRolePath()}/chat-groups/$groupId"
        val loading = text("Loading group settings...", 14f, chatMuted).apply { gravity = Gravity.CENTER; setPadding(0, dp(32), 0, dp(16)) }
        body.addView(loading)
        request(path, onFailure = { loading.text = "Group settings could not load." }) { detail ->
            val group = detail.optJSONObject("group") ?: return@request
            val groupTitle = group.optString("name", groupName)
            val members = detail.optJSONArray("members").objects()
            val isAdmin = group.optBoolean("is_admin")
            val moduleCode = group.optString("module_code")
            val memberCount = group.optInt("member_count", members.size)
            body.removeAllViews()
            val identity = card().apply { gravity = Gravity.CENTER_HORIZONTAL; background = shape(chatSurface, 22, chatLine) }
            identity.addView(chatAvatar(groupTitle), LinearLayout.LayoutParams(dp(68), dp(68)))
            identity.addView(text(groupTitle, 23f, ink, true).apply { gravity = Gravity.CENTER }, margin(12, 4))
            val summary = (listOf("$memberCount ${if (memberCount == 1) "member" else "members"}") + listOfNotNull(moduleCode.takeIf { it.isNotBlank() })).joinToString(" \u00b7 ")
            identity.addView(text(summary, 13f, chatMuted).apply { gravity = Gravity.CENTER; setSingleLine(true); ellipsize = TextUtils.TruncateAt.END; contentDescription = summary })
            fun reload() { showGroupSettings(groupId, groupTitle) }
            fun update(payload: JSONObject) { request(path, "PATCH", payload) { reload() } }
            fun settingButton(container: LinearLayout, label: String, destructive: Boolean = false, action: () -> Unit) {
                val color = if (destructive) Color.rgb(163, 37, 60) else ink
                container.addView(text(label, 15f, color, true).apply {
                    gravity = Gravity.CENTER_VERTICAL; minHeight = dp(50); setPadding(dp(14), dp(12), dp(14), dp(12))
                    background = shape(if (destructive) Color.rgb(255, 241, 243) else Color.WHITE, 15, if (destructive) Color.rgb(240, 205, 212) else chatLine)
                    isFocusable = true; setOnClickListener { action() }
                }, margin(5, 2))
            }
            if (isAdmin) {
                body.addView(text("Group management", 16f, ink, true), margin(19, 4))
                settingButton(body, "Rename group") {
                    val input = EditText(this).apply { setText(groupTitle); setSingleLine(true); selectAll() }
                    val dialog = AlertDialog.Builder(this).setTitle("Rename group").setView(input).setNegativeButton("Cancel", null)
                        .setPositiveButton("Save", null).create()
                    dialog.setOnShowListener {
                        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                            val clean = input.text.toString().trim()
                            if (clean.isBlank()) input.error = "Enter a group name"
                            else { dialog.dismiss(); if (clean != groupTitle) update(JSONObject().put("name", clean)) }
                        }
                    }
                    dialog.show()
                }
                settingButton(body, "Add members") {
                    val existing = members.map { "${it.optString("type")}:${it.optInt("id")}" }.toSet()
                    selectGroupMembers("Add members", moduleCode, existing) { people -> update(JSONObject().put("add_members", people)) }
                }
            }
            body.addView(text("Members", 16f, ink, true), margin(19, 4))
            val memberList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; background = shape(Color.WHITE, 18, chatLine); setPadding(dp(10), dp(4), dp(10), dp(4)) }
            body.addView(memberList, margin(4, 6))
            for ((index, member) in members.withIndex()) {
                if (index > 0) memberList.addView(View(this).apply { setBackgroundColor(chatLine) }, LinearLayout.LayoutParams(-1, dp(1)))
                val memberName = member.optString("name", "Group member")
                val memberType = member.optString("type")
                val memberAdmin = member.optBoolean("is_admin")
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(0, dp(9), 0, dp(9)) }
                row.addView(chatAvatar(memberName), LinearLayout.LayoutParams(dp(42), dp(42)))
                val label = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(10), 0, dp(6), 0) }
                label.addView(text(memberName, 15f, ink, true))
                label.addView(text(when (memberType) { "lecturer" -> "Tutor"; "admin" -> "Administrator"; else -> "Learner" }, 12f, chatMuted))
                row.addView(label, LinearLayout.LayoutParams(0, -2, 1f))
                if (memberAdmin) row.addView(text("Admin", 12f, Color.rgb(12, 111, 92), true).apply { setPadding(dp(9), dp(5), dp(9), dp(5)); background = shape(chatLime, 12) })
                else if (isAdmin && memberType != "admin") row.addView(text("Remove", 12f, Color.rgb(163, 37, 60), true).apply {
                    gravity = Gravity.CENTER; minHeight = dp(44); setPadding(dp(9), dp(5), dp(9), dp(5)); isFocusable = true
                    contentDescription = "Remove $memberName"
                    setOnClickListener {
                        AlertDialog.Builder(this@MainActivity).setTitle("Remove $memberName?").setMessage("This person will no longer receive messages from $groupTitle.")
                            .setNegativeButton("Cancel", null).setPositiveButton("Remove") { _, _ ->
                                update(JSONObject().put("remove_members", JSONArray().put(JSONObject().put("member_type", memberType).put("member_id", member.optInt("id")))))
                            }.show()
                    }
                })
                memberList.addView(row, LinearLayout.LayoutParams(-1, -2))
            }
            if (members.isEmpty()) memberList.addView(text("No members to display", 14f, chatMuted), margin(8, 8))
            if (group.optBoolean("is_member")) settingButton(body, "Leave group", true) {
                AlertDialog.Builder(this).setTitle("Leave $groupTitle?")
                    .setMessage("You will stop receiving group messages. Another member becomes admin if needed; the group closes if you are the last member.")
                    .setNegativeButton("Stay", null).setPositiveButton("Leave") { _, _ ->
                        request("$path/leave", "POST") { exitGroupConversation(groupId) }
                    }.show()
            }
            if (isAdmin) settingButton(body, "Delete group", true) {
                AlertDialog.Builder(this).setTitle("Delete group?").setMessage("This removes the group and its messages for every member.")
                    .setNegativeButton("Cancel", null).setPositiveButton("Delete") { _, _ -> request(path, "DELETE") { exitGroupConversation(groupId) } }.show()
            }
        }
    }

    private fun selectGroupMembers(title: String, moduleCode: String = "", existing: Set<String> = emptySet(), selected: (JSONArray) -> Unit) {
        val moduleFilter = moduleCode.trim().uppercase(Locale.ROOT)
        val input = EditText(this).apply { hint = if (moduleFilter.isBlank()) "Search a name or module code" else "Search members of $moduleFilter"; setSingleLine(true) }
        AlertDialog.Builder(this).setTitle(title).setView(input).setNegativeButton("Cancel", null)
            .setPositiveButton("Search") { _, _ ->
                val query = input.text.toString().trim().ifBlank { moduleFilter }
                if (query.length < 2) { message("Enter a name or module code."); return@setPositiveButton }
                request("/${chatRolePath()}/message-people?q=${Uri.encode(query)}") { data ->
                    val items = (data.optJSONArray("items") ?: JSONArray()).objects().filter { person ->
                        "${person.optString("type")}:${person.optInt("id")}" !in existing &&
                            (moduleFilter.isBlank() || registeredModuleCodes(person).any { it.equals(moduleFilter, ignoreCase = true) })
                    }
                    if (items.isEmpty()) { message("No additional registered members matched this search and module."); return@request }
                    val people = items.distinctBy { "${it.optString("type")}:${it.optInt("id")}" }
                    val checked = BooleanArray(people.size)
                    val labels = people.map { it.optString("full_name") + " \u00b7 " + (if (it.optString("type") == "lecturer") "Tutor" else "Learner") }.toTypedArray()
                    val picker = AlertDialog.Builder(this).setTitle("Choose members").setMultiChoiceItems(labels, checked) { _, index, value -> checked[index] = value }
                        .setNegativeButton("Cancel", null).setPositiveButton("Add selected", null).create()
                    picker.setOnShowListener {
                        picker.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                            val chosen = JSONArray()
                            people.forEachIndexed { index, person -> if (checked[index]) chosen.put(JSONObject().put("member_type", person.optString("type")).put("member_id", person.optInt("id"))) }
                            if (chosen.length() == 0) Toast.makeText(this, "Choose at least one member.", Toast.LENGTH_SHORT).show()
                            else { picker.dismiss(); selected(chosen) }
                        }
                    }
                    picker.show()
                }
            }.show()
    }


    private fun showGroupThread(id: Int, name: String) = showConversation("group", id, name)

    private fun studyChip(container: LinearLayout, label: String, action: () -> Unit) {
        val chip = text(label, 13f, ink, true).apply {
            gravity = Gravity.CENTER
            minHeight = dp(42)
            setPadding(dp(15), dp(8), dp(15), dp(8))
            background = android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf(Color.argb(32, Color.red(cyan), Color.green(cyan), Color.blue(cyan))),
                shape(Color.rgb(247, 249, 252), 18, stroke), null
            )
            isFocusable = true
            contentDescription = label
            setOnClickListener { action() }
        }
        container.addView(chip, LinearLayout.LayoutParams(-2, -2).apply { rightMargin = dp(8); bottomMargin = dp(2) })
    }

    private fun showModuleRobot(prefill: String = "", selectedCode: String = "") {
        enterRoute("module-robot") { showModuleRobot(prefill, selectedCode) }
        heading("Study buddy")

        val hero = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(21), dp(20), dp(21), dp(21))
            background = gradient()
            elevation = dp(4).toFloat()
        }
        hero.addView(text("AROUNUS STUDY CLUB   \u2728", 12f, cyan, true))
        hero.addView(text("Make school click.", 27f, Color.WHITE, true), margin(10, 4))
        hero.addView(text("Find a quiz, catch a live class, or get help with your modules.", 15f, Color.rgb(228, 230, 252)), margin(0, 12))
        val featureTags = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        listOf("QUIZZES" to cyan, "LIVE" to lime, "YOUR MODULES" to Color.rgb(222, 208, 255)).forEach { (label, tint) ->
            featureTags.addView(text(label, 10f, tint, true).apply {
                setPadding(dp(9), dp(6), dp(9), dp(6)); background = shape(Color.argb(35, 255, 255, 255), 11)
            }, LinearLayout.LayoutParams(-2, -2).apply { rightMargin = dp(7) })
        }
        hero.addView(featureTags)
        body.addView(hero, margin(8, 14))

        val module = field("Module name or code (optional)")
        module.setText(selectedCode)
        module.contentDescription = "Filter by module name or code"
        body.addView(text("TRY A QUICK ASK", 11f, muted, true), margin(10, 5))
        val prompts = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(dp(1), dp(1), dp(1), dp(1)) }
        val promptScroll = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; addView(prompts) }
        body.addView(promptScroll, margin(0, 8))

        val question = field("What do you want to learn?")
        question.setSingleLine(false)
        question.minLines = 2
        question.maxLines = 4
        question.gravity = Gravity.TOP or Gravity.START
        question.inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE
        question.setPadding(dp(16), dp(14), dp(16), dp(14))
        if (prefill.isNotBlank()) question.setText(prefill)

        val result = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        body.addView(result)

        fun ask(value: String) {
            if (value.trim().length < 2) { message("Type a question or choose one of the quick asks."); return }
            result.removeAllViews()
            val loading = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(17), dp(16), dp(17), dp(16)); background = shape(panel, 20, stroke)
            }
            loading.addView(ProgressBar(this, null, android.R.attr.progressBarStyleSmall).apply {
                indeterminateTintList = android.content.res.ColorStateList.valueOf(cyan)
            }, LinearLayout.LayoutParams(dp(25), dp(25)))
            loading.addView(text("  On it — checking your Arounus modules…", 14f, muted), LinearLayout.LayoutParams(-2, -2))
            result.addView(loading, margin(8, 6))
            request("/${chatRolePath()}/module-assistant", "POST", JSONObject().put("question", value).put("module_code", module.text.toString().trim())) { data ->
                result.removeAllViews()
                val answer = data.optString("answer").trim()
                val answerCard = card(result).apply {
                    background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.rgb(244, 248, 253), Color.WHITE)).apply {
                        cornerRadius = dp(23).toFloat(); setStroke(dp(1), stroke)
                    }
                }
                val answerTag = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
                answerTag.addView(text("\u2728", 17f, cyan, true))
                answerTag.addView(text("  YOUR STUDY GUIDE", 11f, cyan, true))
                answerCard.addView(answerTag)
                val answerText = text(answer.ifBlank { "I couldn't find a match yet. Try a module name or ask about a quiz, task or live class." }, 15f, ink)
                answerText.setLineSpacing(dp(3).toFloat(), 1.04f)
                answerText.setPadding(0, dp(10), 0, 0)
                val isLong = answer.length > 430
                if (isLong) { answerText.maxLines = 5; answerText.ellipsize = android.text.TextUtils.TruncateAt.END }
                answerCard.addView(answerText)
                if (isLong) {
                    var expanded = false
                    answerCard.addView(text("Read full answer   \u2193", 13f, lime, true).apply {
                        setPadding(0, dp(12), 0, 0)
                        setOnClickListener {
                            expanded = !expanded
                            answerText.maxLines = if (expanded) Int.MAX_VALUE else 5
                            answerText.ellipsize = if (expanded) null else android.text.TextUtils.TruncateAt.END
                            this.text = if (expanded) "Show less   \u2191" else "Read full answer   \u2193"
                        }
                    })
                }

                val sources = data.optJSONArray("sources") ?: JSONArray()
                if (sources.length() > 0) {
                    result.addView(text("PICK UP WHERE YOU LEFT OFF", 11f, muted, true), margin(14, 2))
                    for (i in 0 until sources.length()) {
                        val source = sources.optJSONObject(i) ?: continue
                        val url = source.optString("url")
                        val code = source.optString("module_code")
                        val kind = source.optString("kind").lowercase(Locale.ROOT)
                        val kindLabel = when (kind) { "quiz" -> "PRACTICE QUIZ"; "lesson" -> "VIDEO LESSON"; "live" -> "LIVE SESSION"; else -> "A ROUNUS RESOURCE" }
                        val cleanTitle = source.optString("label").replace("($code)", "").replace("  ", " ").trim().trim('-', '–', ' ')
                        val sourceCard = LinearLayout(this).apply {
                            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
                            setPadding(dp(15), dp(14), dp(15), dp(14))
                            background = GradientDrawable(GradientDrawable.Orientation.TL_BR,
                                if (kind == "live") intArrayOf(Color.rgb(232, 248, 240), Color.WHITE) else intArrayOf(Color.rgb(245, 247, 252), Color.WHITE))
                                .apply { cornerRadius = dp(19).toFloat(); setStroke(dp(1), if (kind == "live") Color.rgb(190, 226, 207) else stroke) }
                            isFocusable = true
                            setOnClickListener {
                                if (url.startsWith("/students?") && accountType == "student") {
                                    Uri.parse("$base$url").getQueryParameter("quiz")?.toIntOrNull()?.let { showQuiz(it) }
                                } else if (url.startsWith("/students/lessons?") && accountType == "student") {
                                    Uri.parse("$base$url").getQueryParameter("lesson")?.toIntOrNull()?.let { showLesson(it) }
                                } else if (url.startsWith("/")) startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$base$url")))
                            }
                        }
                        val copy = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
                        copy.addView(text("$kindLabel   \u00b7   $code", 10f, if (kind == "live") lime else violet, true))
                        copy.addView(text(cleanTitle.ifBlank { source.optString("label") }, 14f, ink, true), margin(5, 0))
                        sourceCard.addView(copy, LinearLayout.LayoutParams(0, -2, 1f))
                        sourceCard.addView(text("OPEN  \u203a", 11f, cyan, true))
                        result.addView(sourceCard, margin(7, 0))
                    }
                }

                val followups = data.optJSONArray("follow_up_questions") ?: JSONArray()
                if (followups.length() > 0) {
                    result.addView(text("KEEP GOING", 11f, muted, true), margin(15, 3))
                    val chips = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
                    val scroller = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; addView(chips) }
                    for (i in 0 until followups.length()) {
                        val next = followups.optString(i)
                        studyChip(chips, next) { question.setText(next); ask(next) }
                    }
                    result.addView(scroller, margin(0, 6))
                }
            }
        }

        studyChip(prompts, "Find a quiz") { ask("Show me quizzes and practice questions") }
        studyChip(prompts, "Check tasks") { ask("Show available tasks and lessons") }
        studyChip(prompts, "Live sessions") { ask("Are there active live sessions?") }
        button("Ask my study buddy") { ask(question.text.toString()) }
         val moduleChooser = Button(this).apply {
             text = "Choose one of my modules"; textSize = 14f; isAllCaps = false; setTextColor(ink); minHeight = dp(49)
             background = shape(Color.rgb(247, 249, 252), 17, stroke); backgroundTintList = null
         }
         body.addView(moduleChooser, margin(8, 2))

        request("/${chatRolePath()}/module-assistant/modules") { data ->
            val modules = data.optJSONArray("items") ?: JSONArray()
            val labels = (0 until modules.length()).mapNotNull { modules.optJSONObject(it) }
            moduleChooser.setOnClickListener {
                if (labels.isEmpty()) { message("No registered modules were found."); return@setOnClickListener }
                AlertDialog.Builder(this).setTitle("Choose a module")
                    .setItems(labels.map { it.optString("module_name") + "  ·  " + it.optString("module_code") }.toTypedArray()) { _, i ->
                        val chosen = labels[i]
                        module.setText(chosen.optString("module_code"))
                        AlertDialog.Builder(this).setTitle(chosen.optString("module_name"))
                            .setItems(arrayOf("Find a quiz or task", "Check live sessions")) { _, choice ->
                                ask(if (choice == 0) "Show available quizzes and tasks" else "Are there active live sessions?")
                            }.show()
                    }.show()
            }
        }
    }

    private fun showConversation(type: String, id: Int, name: String, anonymousId: Int? = null, moduleCodes: List<String>? = null) {
        val isGroup = type == "group"
        val key = if (isGroup) "group:$id" else "conversation:$type:$id:${anonymousId ?: 0}"
        enterRoute(key) { showConversation(type, id, name, anonymousId, moduleCodes) }
        heading(name)
        if (anonymousId == null && (type == "student" || type == "lecturer")) {
            val role = if (type == "lecturer") "Tutor" else "Learner"
            pageSubtitle.textSize = 12f
            pageSubtitle.setTextColor(muted)
            pageSubtitle.setTypeface(null, Typeface.NORMAL)
            fun displayModules(codes: List<String>?) {
                val summary = if (codes == null) "$role \u00b7 Loading modules\u2026" else moduleStatus(type, codes)
                pageSubtitle.text = summary
                pageSubtitle.contentDescription = summary
            }
            displayModules(moduleCodes)
            if (moduleCodes == null && id > 0) request("/${chatRolePath()}/message-people?person_type=${Uri.encode(type)}&person_id=$id") { data ->
                val person = data.optJSONArray("items")?.optJSONObject(0)
                displayModules(registeredModuleCodes(person))
            }
        }
        val version = screenVersion
        menuIcon.text = "‹"
        menuIcon.contentDescription = "Back to chats"
        menuIcon.setOnClickListener { handleBack() }
        var conversationName = name
        var lastGroupInfoRefresh = 0L
        var groupInfoLoading = false
        fun refreshGroupInfo() {
            if (!isGroup || groupInfoLoading || !chatForeground || offlineSession || token.isBlank() || version != screenVersion) return
            groupInfoLoading = true
            lastGroupInfoRefresh = System.currentTimeMillis()
            learnerFetch("/${chatRolePath()}/chat-groups/$id") { data ->
                groupInfoLoading = false
                val group = data?.optJSONObject("group") ?: return@learnerFetch
                conversationName = group.optString("name", name)
                pageTitle.text = conversationName
                val count = group.optInt("member_count")
                val code = group.optString("module_code")
                val summary = "$count ${if (count == 1) "member" else "members"}" + if (code.isNotBlank()) " \u00b7 $code" else ""
                pageSubtitle.text = summary
                pageSubtitle.contentDescription = summary
            }
        }
        if (isGroup) {
            pageSubtitle.text = "Group chat"; pageSubtitle.textSize = 12f; pageSubtitle.setTextColor(muted)
            pageSubtitle.setTypeface(null, Typeface.NORMAL)
            searchIcon.text = "\u2699"; searchIcon.textSize = 24f
            searchIcon.contentDescription = "Group settings"; searchIcon.visibility = View.VISIBLE
            searchIcon.setOnClickListener { showGroupSettings(id, conversationName) }
            refreshGroupInfo()
        } else searchIcon.visibility = View.INVISIBLE
        bottomBar.visibility = View.GONE
        pageScroll.setBackgroundColor(Color.WHITE)
        val rolePath = chatRolePath()
        val threadView = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        body.addView(threadView)
        var serverMessages = mutableListOf<JSONObject>()
        val pendingMessages = mutableListOf<JSONObject>()
        var sending = false
        var sendRevision = 0L
        var loaded = false
        var syncing = false
        var reading = false
        var revision = ""
        var currentMediaIds = emptySet<String>()
        lateinit var renderMessages: (Boolean) -> Unit
        lateinit var syncConversation: () -> Unit
        if (anonymousId == null && type in setOf("student", "lecturer", "landlord", "admin", "group")) {
            chatComposer.background = shape(chatSurface, 18, chatLine)
            chatComposer.visibility = View.VISIBLE
            chatComposer.orientation = LinearLayout.VERTICAL
            val previous = chatDrafts[key]
            val anonymous = CheckBox(this).apply {
                text = "Send anonymously"
                contentDescription = "Send anonymously. Your name and photo will be hidden."
                setTextColor(ink)
                buttonTintList = android.content.res.ColorStateList.valueOf(chatLime)
                isChecked = previous?.second ?: false
            }
            val content = EditText(this).apply {
                hint = "Write a message"
                setHintTextColor(chatMuted); setTextColor(ink); textSize = 16f
                inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE
                minLines = 1; maxLines = 4; minimumHeight = dp(48)
                filters = arrayOf(android.text.InputFilter.LengthFilter(2000))
                setPadding(dp(13), dp(10), dp(13), dp(10))
                background = shape(Color.WHITE, 16, chatLine)
                setText(previous?.first.orEmpty())
            }
            fun remember() { chatDrafts[key] = content.text.toString() to anonymous.isChecked }
            content.addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = remember()
                override fun afterTextChanged(s: Editable?) = Unit
            })
            anonymous.setOnCheckedChangeListener { _, _ -> remember() }
            val textRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
            chatComposer.addView(textRow)
            textRow.addView(content, LinearLayout.LayoutParams(0, -2, 1f))
            lateinit var send: TextView
            send = chatAction("Send", 14f) {
                val value = content.text.toString().trim()
                if (value.isNotEmpty() && !sending) {
                    if (offlineSession || token.isBlank()) {
                        Toast.makeText(this, "Connect to Arounus to send a message.", Toast.LENGTH_SHORT).show()
                        return@chatAction
                    }
                    val anonymousValue = !isGroup && anonymous.isChecked
                    val payload = JSONObject().put("content", value)
                    if (!isGroup) payload.put("recipient_type", type).put("recipient_id", id).put("is_anonymous", anonymousValue)
                    val sendPath = if (isGroup) "/$rolePath/chat-groups/$id/messages" else "/$rolePath/messages"
                    val local = JSONObject().put("content", value).put("is_outgoing", true)
                        .put("created_at", java.time.Instant.now().toString()).put("pending", true)
                    pendingMessages.removeAll { it.optBoolean("failed") && it.optString("content") == value }
                    pendingMessages.add(local)
                    sending = true; sendRevision++; send.isEnabled = false; send.alpha = 0.65f
                    content.setText(""); remember(); renderMessages(true)
                    thread {
                        val result = runCatching {
                            refreshSessionIfNeeded()
                            rawFetch(sendPath, "POST", payload.toString())?.let { JSONObject(it) }
                        }.getOrNull()
                        runOnUiThread {
                            if (version != screenVersion || isDestroyed) {
                                if (!isDestroyed && result == null && chatDrafts[key]?.first.isNullOrBlank()) chatDrafts[key] = value to anonymousValue
                                return@runOnUiThread
                            }
                            sending = false; sendRevision++; send.isEnabled = true; send.alpha = 1f; revision = ""
                            if (result != null && result.optInt("id") > 0) {
                                pendingMessages.remove(local)
                                serverMessages.removeAll { it.optInt("id") == result.optInt("id") }
                                serverMessages.add(result)
                            } else {
                                local.put("pending", false).put("failed", true)
                                if (content.text.isBlank()) { content.setText(value); content.setSelection(content.text.length) }
                                Toast.makeText(this, "Message not confirmed. Check your connection and retry.", Toast.LENGTH_SHORT).show()
                            }
                            renderMessages(true); syncConversation()
                        }
                    }
                }
            }.apply { contentDescription = "Send message" }
            textRow.addView(send, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(8) })
            if (!isGroup) {
                val sent = { if (version == screenVersion) { remember(); revision = ""; syncConversation() } }
                val tools = LinearLayout(this).apply { setPadding(0, dp(7), 0, 0) }
                fun addAttachment(label: String, action: () -> Unit) {
                    val margin = if (tools.childCount == 0) 0 else dp(6)
                    tools.addView(chatAction(label, 13f, action),
                        LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = margin })
                }
                addAttachment("Voice note") { chatMedia.record(type, id, anonymous.isChecked, sent) }
                addAttachment("Video") { chatMedia.pickVideo(type, id, anonymous.isChecked, sent) }
                addAttachment("Photo") { chatMedia.pickPhoto(type, id, anonymous.isChecked, sent) }
                chatComposer.addView(tools)
                if (accountType == "student") chatComposer.addView(anonymous)
            }
        } else line(if (anonymousId != null) "This sender’s identity is private." else "Replies are unavailable for this conversation.")
        renderMessages = { forceEnd ->
            val scrollY = pageScroll.scrollY
            val nearEnd = threadView.bottom - (scrollY + pageScroll.height) < dp(90)
            val messages = (serverMessages + pendingMessages).sortedWith(compareBy<JSONObject> { it.optString("created_at") }.thenBy { it.optInt("id") })
            val mediaIds = messages.mapNotNull { it.optJSONObject("media")?.optString("id")?.takeIf { mediaId -> mediaId.isNotBlank() } }.toSet()
            (currentMediaIds - mediaIds).forEach { chatMedia.expire(it) }
            currentMediaIds = mediaIds
            threadView.removeAllViews()
            if (messages.isEmpty()) threadView.addView(text(if (loaded) (if (isGroup) "Start the group conversation" else "Start your chat with $conversationName") else "Connecting to chat...", 14f, muted).apply {
                gravity = Gravity.CENTER; setPadding(dp(16), dp(65), dp(16), dp(16))
            })
            var lastDay = ""
            for (item in messages) {
                val outgoing = item.optBoolean("is_outgoing")
                val day = item.optString("created_at").take(10)
                if (day != lastDay) {
                    threadView.addView(text(day, 12f, muted).apply { gravity = Gravity.CENTER; setPadding(0, dp(18), 0, dp(10)) })
                    lastDay = day
                }
                val bubble = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(14), dp(10), dp(14), dp(8))
                    val round = dp(17).toFloat()
                    val tail = dp(5).toFloat()
                    background = shape(if (outgoing) Color.rgb(87, 60, 165) else chatSurface, 17,
                        if (outgoing) null else chatLine).apply {
                        cornerRadii = floatArrayOf(round, round, round, round,
                            if (outgoing) tail else round, if (outgoing) tail else round,
                            if (outgoing) round else tail, if (outgoing) round else tail)
                    }
                }
                if (isGroup && !outgoing) bubble.addView(text(item.optString("sender_name", "Group member"), 13f, Color.rgb(87, 60, 165), true).apply {
                    maxWidth = minOf(dp(450), (resources.displayMetrics.widthPixels * 0.7f).toInt())
                }, margin(0, 4))
                val media = item.optJSONObject("media")
                val mediaId = media?.optString("id").orEmpty()
                if (media != null && mediaId.isNotBlank()) {
                    val kind = media.optString("kind")
                    fun removeMedia() {
                        if (version == screenVersion && bubble.parent === threadView) {
                            threadView.removeView(bubble)
                            chatMedia.expire(mediaId)
                        }
                    }
                    val ends = media.optLong("expires_at", 0)
                    if (ends > 0) {
                        bubble.tag = ends
                        bubble.postDelayed({ removeMedia() }, (ends - System.currentTimeMillis()).coerceAtLeast(0))
                    }
                    val attachmentLabel = when (kind) {
                        "voice" -> "Play voice note"
                        "image" -> "View photo"
                        else -> "Play video"
                    }
                    bubble.addView(chatAction(attachmentLabel, 14f) {
                        chatMedia.play(mediaId, kind, { milliseconds ->
                            bubble.postDelayed({ removeMedia() }, milliseconds)
                        }, { removeMedia() })
                    })
                } else {
                    bubble.addView(text(item.optString("content"), 16f, if (outgoing) Color.WHITE else ink).apply {
                        maxWidth = minOf(dp(450), (resources.displayMetrics.widthPixels * 0.7f).toInt())
                    })
                }
                val time = item.optString("created_at").drop(11).take(5)
                val read = !item.isNull("read_at") && item.optString("read_at").isNotBlank()
                val delivered = !item.isNull("delivered_at") && item.optString("delivered_at").isNotBlank()
                val delivery = when {
                    !outgoing -> ""
                    item.optBoolean("pending") -> "Sending"
                    item.optBoolean("failed") -> "Not confirmed"
                    isGroup -> "\u2713 Sent"
                    read -> "\u2713\u2713 Seen"
                    delivered -> "\u2713\u2713 Delivered"
                    else -> "\u2713 Sent"
                }
                val footerColor = when {
                    outgoing && read -> chatLime
                    outgoing && item.optBoolean("failed") -> Color.rgb(255, 215, 208)
                    outgoing -> Color.rgb(240, 233, 255)
                    else -> chatMuted
                }
                bubble.addView(text(if (delivery.isBlank()) time else "$time  $delivery", 11f, footerColor).apply {
                    gravity = Gravity.END
                    contentDescription = if (delivery.isBlank()) time else "$time, ${delivery.replace("\u2713", "").trim()}"
                }, margin(4, 0))
                threadView.addView(bubble, LinearLayout.LayoutParams(-2, -2).apply {
                    gravity = if (outgoing) Gravity.END else Gravity.START; topMargin = dp(7)
                })
            }
            pageScroll.post {
                if (version == screenVersion) pageScroll.scrollTo(0, if (forceEnd || nearEnd) threadView.bottom else scrollY)
            }
        }

        fun markSeen() {
            if (isGroup || reading || !chatForeground || !hasWindowFocus() || updateGate.visibility == View.VISIBLE || version != screenVersion) return
            val unreadIds = serverMessages.filter { it.optBoolean("unread") && !it.optBoolean("is_outgoing") }.map { it.optInt("id") }.filter { it > 0 }
            if (unreadIds.isEmpty()) return
            reading = true
            thread {
                val success = runCatching { postChatReceipts(rolePath, "read", unreadIds) }.getOrDefault(false)
                val unread = if (success) runCatching { rawFetch("/$rolePath/messages/unread")?.let { JSONObject(it).optInt("count") } }.getOrNull() else null
                runOnUiThread {
                    if (version != screenVersion || isDestroyed) return@runOnUiThread
                    reading = false
                    if (success) serverMessages.filter { it.optInt("id") in unreadIds }.forEach { it.put("unread", false) }
                    unread?.let { updateUnreadMessageBadge(it); updateNavigation() }
                }
            }
        }
        val threadQuery = if (anonymousId != null) "anonymous_id=$anonymousId" else "peer_type=${Uri.encode(type)}&peer_id=$id"
        syncConversation = sync@{
            if (version != screenVersion || isDestroyed || syncing || !chatForeground || offlineSession || token.isBlank()) return@sync
            syncing = true
            val requestedRevision = revision
            val requestedSendRevision = sendRevision
            thread {
                val response = runCatching {
                    refreshSessionIfNeeded()
                    val syncPath = if (isGroup) "/$rolePath/chat-groups/$id/sync?revision=${Uri.encode(requestedRevision)}"
                        else "/$rolePath/messages/sync?$threadQuery&revision=${Uri.encode(requestedRevision)}"
                    rawFetch(syncPath, notFoundAsEmpty = isGroup)
                }.getOrNull()
                val data = response?.takeUnless { it == "[]" }?.let { runCatching { JSONObject(it) }.getOrNull() }
                runOnUiThread {
                    if (version != screenVersion || isDestroyed) return@runOnUiThread
                    syncing = false
                    if (isGroup && response == "[]") { exitGroupConversation(id); return@runOnUiThread }
                    if (data != null && requestedSendRevision == sendRevision && !sending) {
                        revision = data.optString("revision")
                        if (data.optBoolean("changed")) {
                            serverMessages = data.optJSONArray("items").objects().toMutableList()
                            val firstLoad = !loaded
                            loaded = true; renderMessages(firstLoad)
                        }
                        markSeen()
                    } else if (!loaded && data == null) message("Connecting to chat. Retrying automatically.")
                    if (data != null) message("")
                }
                if (!isGroup) data?.let { acknowledgeChatDelivery(rolePath, it) }
            }
        }
        fun poll() {
            if (version != screenVersion || isDestroyed) return
            syncConversation()
            if (isGroup && System.currentTimeMillis() - lastGroupInfoRefresh >= 30000L) refreshGroupInfo()
            sessionHandler.postDelayed({ poll() }, 2500L)
        }
        renderMessages(false)
        poll()
    }

    private fun postChatReceipts(role: String, action: String, ids: List<Int>): Boolean = ids.distinct().chunked(500).all { batch ->
        rawFetch("/$role/messages/$action", "POST", JSONObject().put("message_ids", JSONArray(batch)).toString()) != null
    }

    private fun acknowledgeChatDelivery(role: String, sync: JSONObject) {
        val ids = sync.optJSONArray("delivery_items").objects().map { it.optInt("id") }.filter { it > 0 }
        if (ids.isNotEmpty()) runCatching { postChatReceipts(role, "delivered", ids) }
    }

    private fun moduleStatus(type: String, moduleCodes: List<String>): String {
        val role = if (type == "lecturer") "Tutor" else "Learner"
        val separator = " \u00b7 "
        return if (moduleCodes.isEmpty()) role + separator + "No registered modules" else (listOf(role) + moduleCodes).joinToString(separator)
    }

    private fun watchMediaExpiry(version: Int, threadView: LinearLayout, rows: MutableMap<String, View>) {
        if (rows.isEmpty() || version != screenVersion) return
        sessionHandler.postDelayed({
            if (rows.isEmpty() || version != screenVersion || isDestroyed) return@postDelayed
            if (!chatForeground) {
                watchMediaExpiry(version, threadView, rows)
                return@postDelayed
            }
            thread {
                val available = runCatching {
                    refreshSessionIfNeeded()
                    val payload = rawFetch("/${chatRolePath()}/messages") ?: return@runCatching null
                    val messages = JSONArray(payload)
                    (0 until messages.length()).mapNotNull { index ->
                        messages.optJSONObject(index)?.optJSONObject("media")?.let {
                            it.optString("id") to it.optLong("expires_at", 0)
                        }
                    }.toMap()
                }.getOrNull()
                runOnUiThread {
                    if (version != screenVersion || isDestroyed) return@runOnUiThread
                    if (available != null) {
                        val iterator = rows.iterator()
                        while (iterator.hasNext()) {
                            val entry = iterator.next()
                            if (entry.key !in available) {
                                threadView.removeView(entry.value)
                                chatMedia.expire(entry.key)
                                iterator.remove()
                            } else {
                                val expiry = available[entry.key] ?: 0
                                val mediaId = entry.key
                                val bubble = entry.value
                                if (expiry > 0 && bubble.tag != expiry) {
                                    bubble.tag = expiry
                                    bubble.postDelayed({
                                        threadView.removeView(bubble)
                                        rows.remove(mediaId)
                                        chatMedia.expire(mediaId)
                                    }, (expiry - System.currentTimeMillis()).coerceAtLeast(0))
                                }
                            }
                        }
                    }
                    watchMediaExpiry(version, threadView, rows)
                }
            }
        }, 20000)
    }

    private fun showDeletionRequest() {
        enterRoute("deletion") { showDeletionRequest() }
        heading("Request account deletion")
        line("You can ask Arounus to delete your student account and associated data. Some academic records may need to be retained for legal or operational reasons.")
        button("Write deletion request to administrator") {
            heading("Request account deletion")
            val content = field("Your request").apply { setText("Please delete my Arounus Student account and associated data. Please confirm what will be deleted and whether any records must be retained.") }
            button("Send deletion request") {
                request("/${chatRolePath()}/messages", "POST", JSONObject().put("recipient_type", "admin").put("recipient_id", 0).put("content", content.text.toString())) {
                    heading("Request sent")
                    line("Your request was sent to the Arounus administrator.")
                    button("Back to home") { showHome() }
                }
            }
            button("Cancel") { showHome() }
        }
        button("Back to home") { showHome() }
    }

    private fun showPosts() {
        enterRoute("posts") { showPosts() }
        heading("Community posts")
        request("/fun/posts") { data ->
            val content = field("Share an update")
            button("Post") {
                if (content.text.isBlank()) { message("Write a post first."); return@button }
                request("/fun/posts", "POST", form = mapOf("content" to content.text.toString())) { showPosts() }
            }
            val items = data.optJSONArray("items") ?: JSONArray()
            if (items.length() == 0) line("No posts yet.")
            for (i in 0 until items.length()) {
                val item = items.optJSONObject(i) ?: continue
                line("${item.optString("author_name")} · ${item.optString("created_at")}\n${item.optString("content")}")
                if (item.optBoolean("can_reply")) button("Reply") {
                    val reply = field("Reply to this post")
                    button("Send reply") {
                        if (reply.text.isBlank()) return@button
                        request("/fun/posts", "POST", form = mapOf("content" to reply.text.toString(), "parent_id" to item.optString("id"))) { showPosts() }
                    }
                }
            }
        }
    }

    private fun showResults(studentNumber: String) {
        enterRoute("results") { showResults(studentNumber) }
        heading("My results")
        if (studentNumber.isBlank() || offlineSession) {
            line("Sign in online to check your latest marks and scripts.")
            return
        }
        request("/results/${Uri.encode(studentNumber)}") { data ->
            val items = data.optJSONArray("items").objects().sortedByDescending { learnerTimestamp(it.optString("submitted_at")) }
            if (items.isEmpty()) emptyState("✓", "No results yet", "Your scores will appear after you complete a quiz.")
            items.forEach { item ->
                val title = item.optString("quiz_title", "Quiz")
                val view = resultCard(title, item)
                val id = item.optInt("submission_id")
                if (id > 0) funAction(view, "Save marked script") { exportScript("/student/submission/$id/pdf", "${title}_marked_script.pdf") }
                val module = item.optString("module_code")
                if (module.isNotBlank()) funAction(view, "Review video lessons") { showModuleContent(module, section = "Video lessons") }
            }
        }
    }

    private fun resultCard(title: String, result: JSONObject): LinearLayout = card().apply {
        addView(text(title, 20f, ink, true))
        val subtitle = listOf(result.optString("module_code"), learnerDate(result.optString("submitted_at")))
            .filter(String::isNotBlank).joinToString(" · ")
        if (subtitle.isNotEmpty()) addView(text(subtitle, 13f, muted), margin(4, 0))
        addView(text("${result.optString("total_score")} / ${result.optString("max_score")}", 27f, chatLime, true), margin(7, 0))
        addView(text(if (result.optBoolean("fully_marked")) "Final result" else "Awaiting final marking", 14f, muted), margin(4, 1))
    }

    @Suppress("DEPRECATION")
    private fun exportScript(path: String, name: String) {
        if (offlineSession || !signedIn()) { message("Connect to save the PDF."); return }
        scriptExport = path to studentNumber()
        try {
            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "application/pdf"
                putExtra(Intent.EXTRA_TITLE, name.replace(Regex("[^\\p{L}\\p{N}._-]+"), "_"))
            }
            startActivityForResult(intent, 72)
        } catch (_: android.content.ActivityNotFoundException) {
            scriptExport = null
            message("No document picker is available.")
        }
    }

    private fun saveScript(export: Pair<String, String>, destination: Uri) {
        message("Preparing the PDF…")
        thread {
            val result = runCatching {
                val (path, account) = export
                check(studentNumber() == account && !offlineSession) { "Sign in again to save this script." }
                refreshSessionIfNeeded()
                val session = token
                check(session.isNotBlank() && studentNumber() == account) { "Sign in again to save this script." }
                val file = File.createTempFile("learner-script-", ".pdf", cacheDir)
                try {
                    val connection = (URL(base + path).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 15000; readTimeout = 20000; instanceFollowRedirects = false; useCaches = false
                        setRequestProperty("X-Student-Token", session)
                    }
                    try {
                        check(connection.responseCode == 200 && connection.contentType?.startsWith("application/pdf") == true) {
                            "The PDF could not be downloaded."
                        }
                        connection.inputStream.use { input -> file.outputStream().use { output -> input.copyTo(output) } }
                    } finally { connection.disconnect() }
                    val output = contentResolver.openOutputStream(destination, "wt") ?: error("The selected file could not be opened.")
                    output.use { out -> file.inputStream().use { input -> input.copyTo(out) } }
                } finally { file.delete() }
            }
            runOnUiThread { if (!isDestroyed) message(if (result.isSuccess) "PDF saved." else result.exceptionOrNull()?.message ?: "Could not save the PDF.") }
        }
    }

    private fun cacheable(path: String): Boolean = path == "/student/me" || path == "/student/quiz-modules" ||
        path == "/student/lessons" || path.startsWith("/student/lessons?module_code=") ||
        path.startsWith("/student/module-tutors/") || path.startsWith("/student/quizzes/by-module/") ||
        Regex("^/student/(quiz|lesson)/[0-9]+$").matches(path)

    private fun activateModule(code: String) {
        val clean = code.replace(Regex("[^A-Za-z0-9_-]"), "")
        if (clean.isBlank()) return
        val changed = activeModule != clean
        activeModule = clean
        getSharedPreferences("student", MODE_PRIVATE).edit().putString("active_module", clean).apply()
        if (!offlineSession && token.isNotBlank()) syncActiveModule(clean, changed)
    }

    private fun learnerFetch(path: String, emptyOnNotFound: Boolean = false, done: (JSONObject?) -> Unit) {
        val version = screenVersion
        val account = studentNumber()
        thread {
            val value = runCatching {
                val payload = if (offlineSession && !hasValidatedInternet()) offlineLibrary.get(account, path) else if (offlineSession) {
                    resumeOnlineSession()
                    null
                } else {
                    refreshSessionIfNeeded()
                    rawFetch(path, notFoundAsEmpty = emptyOnNotFound)
                }
                payload?.let { if (it.trimStart().startsWith("{")) JSONObject(it) else JSONObject().put("items", JSONArray(it)) }
            }.getOrNull()
            runOnUiThread { if (version == screenVersion && !isDestroyed) done(value) }
        }
    }

    private fun rawFetch(path: String, method: String = "GET", json: String? = null, notFoundAsEmpty: Boolean = false): String? {
        val connection = (URL(base + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method; connectTimeout = 12000; readTimeout = 15000
            useCaches = false
            setRequestProperty(chatTokenHeader(), token)
            if (json != null) {
                doOutput = true; setRequestProperty("Content-Type", "application/json")
                outputStream.use { it.write(json.toByteArray(Charsets.UTF_8)) }
            }
        }
        return try {
            val code = connection.responseCode
            when {
                code in 200..299 -> connection.inputStream.bufferedReader().use { it.readText() }
                code == 404 && notFoundAsEmpty -> "[]"
                else -> null
            }
        }
        finally { connection.disconnect() }
    }

    private fun syncActiveModule(module: String, changed: Boolean) {
        if (!syncingModule.compareAndSet(false, true)) return
        thread {
            try {
                if (changed) {
                    offlineLibrary.keepOnlyModule(studentNumber(), module)
                    val mediaRoot = File(filesDir, "offline_videos/${studentNumber()}")
                    mediaRoot.listFiles()?.filter { it.name != module }?.forEach { it.deleteRecursively() }
                }
                refreshSessionIfNeeded()
                val number = studentNumber()
                val quizPath = "/student/quizzes/by-module/${Uri.encode(module)}"
                val lessonPath = "/student/lessons?module_code=${Uri.encode(module)}"
                val quizList = rawFetch(quizPath)
                if (quizList != null && activeModule == module) {
                    offlineLibrary.put(number, quizPath, module, quizList)
                    val quizzes = JSONArray(quizList)
                    for (i in 0 until quizzes.length()) {
                        if (activeModule != module) break
                        val id = quizzes.optJSONObject(i)?.optInt("id") ?: continue
                        val path = "/student/quiz/$id"
                        rawFetch(path)?.let { offlineLibrary.put(number, path, module, it) }
                    }
                }
                val lessonList = rawFetch(lessonPath)
                if (lessonList != null && activeModule == module) {
                    offlineLibrary.put(number, lessonPath, module, lessonList)
                    val lessons = JSONArray(lessonList)
                    for (i in 0 until lessons.length()) {
                        if (activeModule != module) break
                        val id = lessons.optJSONObject(i)?.optInt("id") ?: continue
                        val path = "/student/lesson/$id"
                        val lessonJson = rawFetch(path)?.also { offlineLibrary.put(number, path, module, it) }
                            ?: offlineLibrary.get(number, path)
                        if (lessonJson != null) saveSmallVideo(module, id, JSONObject(lessonJson).optString("video_url"))
                    }
                }
            } catch (_: Exception) { /* The online screens still work if background sync fails. */ }
            finally {
                syncingModule.set(false)
                val latest = activeModule
                if (latest != module && latest.isNotBlank() && !offlineSession && token.isNotBlank()) syncActiveModule(latest, true)
            }
        }
    }

    private fun saveSmallVideo(module: String, id: Int, url: String) {
        val address = if (url.startsWith("/")) base + url else url
        if (!address.startsWith("https://") || activeModule != module) return
        val folder = File(filesDir, "offline_videos/${studentNumber()}/$module")
        val target = File(folder, "$id.mp4")
        if (target.isFile) return
        if ((folder.listFiles()?.sumOf { it.length() } ?: 0L) > 100_000_000L) return
        folder.mkdirs()
        val temporary = File(folder, "$id.part")
        runCatching {
            val connection = (URL(address).openConnection() as HttpURLConnection).apply { connectTimeout = 10000; readTimeout = 15000 }
            try {
                if (connection.responseCode !in 200..299 || connection.contentLengthLong > 25_000_000L) return
                connection.inputStream.use { input -> temporary.outputStream().use { output ->
                    val buffer = ByteArray(8192); var total = 0L
                    while (true) {
                        val count = input.read(buffer); if (count < 0) break
                        total += count; if (total > 25_000_000L || activeModule != module) return
                        output.write(buffer, 0, count)
                    }
                } }
                if (!temporary.renameTo(target)) temporary.delete()
            } finally { connection.disconnect(); if (temporary.exists()) temporary.delete() }
        }
    }

    private fun syncPendingSubmissions() {
        if (token.isBlank() || !syncingPending.compareAndSet(false, true)) return
        thread {
            try {
                for ((id, path, json) in offlineLibrary.pending(studentNumber())) {
                    if (rawFetch(path, "POST", json) != null) offlineLibrary.removePending(id) else break
                }
            } catch (_: Exception) { }
            finally { syncingPending.set(false) }
        }
    }

    private fun refreshSessionIfNeeded() {
        if (accountType != "student") return
        synchronized(refreshLock) {
            val current = token
            if (current.isBlank()) return
            val expiry = runCatching {
                String(Base64.decode(current.substringBefore('.'), Base64.URL_SAFE or Base64.NO_WRAP), Charsets.UTF_8).split(':').last().toLong()
            }.getOrDefault(0L)
            if (expiry - System.currentTimeMillis() / 1000 > 60 * 60) return
            runCatching {
                val connection = (URL("$base/students/session/refresh").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"; connectTimeout = 10000; readTimeout = 10000
                    setRequestProperty("X-Student-Token", current)
                }
                if (connection.responseCode == 200) {
                    val updated = JSONObject(connection.inputStream.bufferedReader().use { it.readText() }).optString("token")
                    if (updated.isNotBlank()) {
                        token = updated
                        getSharedPreferences("student", MODE_PRIVATE).edit().putString("token", updated).apply()
                    }
                }
                connection.disconnect()
            }
        }
    }

    private fun request(path: String, method: String = "GET", payload: JSONObject? = null, form: Map<String, String>? = null, onFailure: (() -> Unit)? = null, done: (JSONObject) -> Unit) {
        message("Loading…")
        val requestedOnScreen = screenVersion
        val finished = AtomicBoolean(false)
        Handler(Looper.getMainLooper()).postDelayed({
            if (requestedOnScreen == screenVersion && finished.compareAndSet(false, true)) {
                onFailure?.invoke()
                showError("Connection timed out. Check your internet connection and try again.")
            }
        }, 30000)
        thread {
            val account = studentNumber()
            val saved = if (method == "GET" && cacheable(path)) offlineLibrary.get(account, path) else null
            fun deliver(response: String, fromCache: Boolean = false) = runOnUiThread {
                if (requestedOnScreen != screenVersion || !finished.compareAndSet(false, true)) return@runOnUiThread
                message(if (fromCache) "Saved offline copy" else "")
                done(if (response.trimStart().startsWith("{")) JSONObject(response) else JSONObject().put("items", JSONArray(response)))
            }
            if (offlineSession && hasValidatedInternet()) {
                runOnUiThread { if (requestedOnScreen == screenVersion) message("Online connection found. Syncing with Arounus…") }
                resumeOnlineSession()
                return@thread
            }
            if (offlineSession || (token.isBlank() && path !in setOf("/students/login", "/students/register", "/lecturers/login"))) {
                val internetAvailable = hasValidatedInternet()
                if (!internetAvailable && method == "POST" && payload != null && Regex("^/(quiz|lesson)/[0-9]+/submit$").matches(path)) {
                    offlineLibrary.queue(account, path, payload.toString())
                    deliver("{\"queued_offline\":true}", true)
                    return@thread
                }
                if (!internetAvailable && saved != null) deliver(saved, true) else runOnUiThread {
                    if (requestedOnScreen == screenVersion && finished.compareAndSet(false, true)) {
                        showError(if (internetAvailable) "Sign in online to sync your current learning." else "This page has not been saved for offline use yet.")
                    }
                }
                return@thread
            }
            try {
                if (accountType == "student" && path !in setOf("/students/login", "/students/register", "/lecturers/login")) refreshSessionIfNeeded()
                val connection = (URL(base + path).openConnection() as HttpURLConnection).apply {
                    requestMethod = method; connectTimeout = 15000; readTimeout = 15000
                    if (token.isNotEmpty()) setRequestProperty(chatTokenHeader(), token)
                    if (payload != null) { doOutput = true; setRequestProperty("Content-Type", "application/json"); outputStream.use { it.write(payload.toString().toByteArray()) } }
                    if (form != null) {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
                        val encoded = form.entries.joinToString("&") { "${URLEncoder.encode(it.key, "UTF-8") }=${URLEncoder.encode(it.value, "UTF-8")}" }
                        outputStream.use { it.write(encoded.toByteArray(Charsets.UTF_8)) }
                    }
                }
                val code = connection.responseCode
                val response = (if (code in 200..299) connection.inputStream else connection.errorStream).bufferedReader().use { it.readText() }
                connection.disconnect()
                if (code in 200..299 && method == "GET" && cacheable(path)) offlineLibrary.put(account, path, if (path.contains("/by-module/") || path.contains("module_code=") || Regex("^/student/(quiz|lesson)/[0-9]+$").matches(path)) activeModule else "", response)
                if (code in 200..299) {
                    deliver(response)
                    if (path == "/student/me") syncPendingSubmissions()
                    return@thread
                }
                runOnUiThread {
                    if (requestedOnScreen != screenVersion || !finished.compareAndSet(false, true)) return@runOnUiThread
                    onFailure?.invoke()
                    val detail = runCatching { JSONObject(response).optString("detail") }.getOrDefault(response)
                    if (code == 404 && path.startsWith("/results/")) { message(""); line("No results yet.") }
                    else if (code == 401 && path !in setOf("/students/login", "/lecturers/login")) {
                        if (accountType == "lecturer") { token = ""; accountType = "student"; getSharedPreferences("student", MODE_PRIVATE).edit().remove("lecturer_token").remove("account_type").apply(); showLogin(); return@runOnUiThread }
                        token = ""; offlineSession = false
                        getSharedPreferences("student", MODE_PRIVATE).edit().remove("token").apply()
                        showLogin()
                        message("Online session ended. Sign in again to sync your learning.")
                    } else showError(detail.ifBlank { "Request failed ($code)." })
                }
            } catch (e: Exception) {
                if (saved != null && !hasValidatedInternet()) deliver(saved, true)
                else runOnUiThread {
                    if (requestedOnScreen == screenVersion && finished.compareAndSet(false, true)) {
                        onFailure?.invoke()
                        showError(if (hasValidatedInternet()) "Arounus could not refresh this page. Saved offline content was not shown while online." else "No connection. This page has not been saved offline yet.")
                    }
                }
            }
        }
    }
}
