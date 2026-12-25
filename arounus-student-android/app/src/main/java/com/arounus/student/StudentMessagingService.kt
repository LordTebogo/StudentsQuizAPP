package com.arounus.student

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

class StudentMessagingService : FirebaseMessagingService() {
    override fun onNewToken(value: String) {
        register(value)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val title = message.notification?.title ?: message.data["title"] ?: "Arounus"
        val body = message.notification?.body ?: message.data["body"] ?: "You have a new update."
        val manager = getSystemService(NotificationManager::class.java)
        val channel = "student_updates"
        manager.createNotificationChannel(NotificationChannel(channel, "Arounus updates", NotificationManager.IMPORTANCE_DEFAULT))
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val replyTarget = ChatNotificationTarget.fromPush(message.data)
        if (replyTarget != null) {
            val canReply = NotificationReplyNetwork.session(this, replyTarget) != null
            ChatReplyNotifications.initial(this, replyTarget, title, body, canReply)
            if (canReply) {
                // Fetch private content with the recipient's session rather than putting it in the FCM payload.
                val preview = NotificationReplyNetwork.preview(this, replyTarget)
                if (preview != null) {
                    ChatReplyNotifications.preview(this, replyTarget, preview)
                    NotificationReplyNetwork.acknowledgeDelivery(this, replyTarget)
                }
            }
            return
        }
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("notification_url", message.data["url"] ?: "")
            putExtra("notification_tag", message.data["tag"] ?: "")
        }
        val notificationKey = message.data["tag"] ?: message.messageId ?: title
        val pending = PendingIntent.getActivity(this, notificationKey.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = android.app.Notification.Builder(this, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(pending)
            .build()
        manager.notify(notificationKey.hashCode(), notification)
    }

    private fun register(value: String) {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val prefs = getSharedPreferences("student", MODE_PRIVATE)
        val role = if (prefs.getString("account_type", "student") == "lecturer") "lecturer" else "student"
        val session = prefs.getString(if (role == "lecturer") "lecturer_token" else "token", "").orEmpty()
        if (session.isBlank()) return
        thread { registerDevice(role, session, value) }
    }

    companion object {
        fun registerDevice(role: String, session: String, value: String) {
            if (role !in setOf("student", "lecturer") || session.isBlank() || value.isBlank()) return
            runCatching {
                val connection = (URL("https://arounus.com/$role/notifications/android").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"; connectTimeout = 10000; readTimeout = 10000
                    setRequestProperty(if (role == "lecturer") "X-Lecturer-Token" else "X-Student-Token", session)
                    setRequestProperty("Content-Type", "application/json")
                    doOutput = true
                }
                try {
                    connection.outputStream.use { it.write(JSONObject().put("token", value).toString().toByteArray()) }
                    val code = connection.responseCode
                    if (code !in 200..299) android.util.Log.w("ArounusPush", "Device registration returned HTTP $code")
                    else connection.inputStream.close()
                } finally { connection.disconnect() }
            }.onFailure { android.util.Log.w("ArounusPush", "Device registration failed: ${it.javaClass.simpleName}") }
        }
    }
}
