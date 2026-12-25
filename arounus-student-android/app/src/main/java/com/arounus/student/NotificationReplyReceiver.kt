package com.arounus.student

import android.Manifest
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** A reply target consists only of server-issued identifiers, never an account token. */
internal data class ChatNotificationTarget(
    val role: String, val accountId: Int, val messageId: Int, val groupId: Int, val groupMessageId: Int,
) {
    val tag: String get() = if (groupId > 0) "group-message-$groupId-$groupMessageId" else "message-$messageId"
    val notificationId: Int get() = tag.hashCode()
    val openUrl: String get() = if (groupId > 0) "/${role}s/messages?group=$groupId" else "/${role}s/messages?message=$messageId"
    val query: String get() = "account_id=$accountId&message_id=$messageId&group_id=$groupId&group_message_id=$groupMessageId"
    val title: String get() = if (groupId > 0) "New group message" else "New Arounus message"
    val genericBody: String get() = if (groupId > 0) "You have a new group message." else "You have a new message."
    fun replyUri(): Uri = Uri.Builder().scheme("arounus-reply").authority("notification")
        .appendPath(role).appendPath(accountId.toString()).appendPath(messageId.toString())
        .appendPath(groupId.toString()).appendPath(groupMessageId.toString()).build()

    companion object {
        private fun validated(role: String?, accountId: Int, messageId: Int, groupId: Int, groupMessageId: Int): ChatNotificationTarget? {
            if (role !in setOf("student", "lecturer") || accountId < 1) return null
            val direct = messageId > 0 && groupId == 0 && groupMessageId == 0
            val group = messageId == 0 && groupId > 0 && groupMessageId > 0
            return if (direct || group) ChatNotificationTarget(role!!, accountId, messageId, groupId, groupMessageId) else null
        }
        fun fromPush(data: Map<String, String>): ChatNotificationTarget? = validated(
            data["reply_role"], data["reply_account_id"]?.toIntOrNull() ?: 0,
            data["reply_message_id"]?.toIntOrNull() ?: 0, data["reply_group_id"]?.toIntOrNull() ?: 0,
            data["reply_group_message_id"]?.toIntOrNull() ?: 0,
        )?.takeIf { it.tag == data["tag"] }

        fun fromUri(uri: Uri?): ChatNotificationTarget? {
            if (uri == null || uri.scheme != "arounus-reply" || uri.authority != "notification") return null
            val parts = uri.pathSegments
            if (parts.size != 5) return null
            return validated(parts[0], parts[1].toIntOrNull() ?: 0, parts[2].toIntOrNull() ?: -1,
                parts[3].toIntOrNull() ?: -1, parts[4].toIntOrNull() ?: -1)
        }
    }
}

internal object NotificationReplyNetwork {
    private const val BASE = "https://arounus.com"
    data class Response(val code: Int, val json: JSONObject?)

    fun session(context: Context, target: ChatNotificationTarget): String? = runCatching {
        val prefs = context.getSharedPreferences("student", Context.MODE_PRIVATE)
        val role = if (prefs.getString("account_type", "student") == "lecturer") "lecturer" else "student"
        if (role != target.role) return@runCatching null
        prefs.getString(if (role == "lecturer") "lecturer_token" else "token", "").orEmpty().takeIf { it.isNotBlank() }
    }.getOrNull()

    private fun request(target: ChatNotificationTarget, session: String, path: String, payload: JSONObject? = null): Response? = runCatching {
        val connection = (URL(BASE + path).openConnection() as HttpURLConnection).apply {
            requestMethod = if (payload == null) "GET" else "POST"
            connectTimeout = 3200; readTimeout = 4800; useCaches = false
            instanceFollowRedirects = false
            setRequestProperty("Cache-Control", "no-store")
            setRequestProperty(if (target.role == "lecturer") "X-Lecturer-Token" else "X-Student-Token", session)
            if (payload != null) {
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                doOutput = true
            }
        }
        try {
            if (payload != null) connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val data = stream?.bufferedReader()?.use { it.readText() }
            Response(code, data?.let { runCatching { JSONObject(it) }.getOrNull() })
        } finally { connection.disconnect() }
    }.getOrNull()

    fun preview(context: Context, target: ChatNotificationTarget): JSONObject? {
        val credential = session(context, target) ?: return null
        val result = request(target, credential, "/${target.role}/notifications/chat-preview?${target.query}")
        // Never display content from an account that signed out or changed during the request.
        return result?.takeIf { it.code == 200 && session(context, target) == credential }?.json?.takeIf { it.optBoolean("can_reply") }
    }

    fun acknowledgeDelivery(context: Context, target: ChatNotificationTarget) {
        if (target.messageId == 0) return
        val session = session(context, target) ?: return
        request(target, session, "/${target.role}/messages/delivered", JSONObject().put("message_ids", JSONArray(listOf(target.messageId))))
    }

    fun reply(context: Context, target: ChatNotificationTarget, content: String): Response? {
        val session = session(context, target) ?: return Response(401, null)
        val payload = JSONObject().put("account_id", target.accountId).put("message_id", target.messageId)
            .put("group_id", target.groupId).put("group_message_id", target.groupMessageId).put("content", content)
        return request(target, session, "/${target.role}/notifications/reply", payload)
    }
}

internal object ChatReplyNotifications {
    const val ACTION_REPLY = "com.arounus.student.REPLY_TO_NOTIFICATION"
    const val REPLY_INPUT = "arounus_notification_reply_text"
    private const val CHANNEL = "student_updates"
    private val replyStates = LinkedHashMap<String, Int>()

    private fun remember(tag: String, state: Int) {
        replyStates[tag] = state
        while (replyStates.size > 256) replyStates.remove(replyStates.keys.first())
    }

    private fun manager(context: Context): NotificationManager = context.getSystemService(NotificationManager::class.java).apply {
        createNotificationChannel(NotificationChannel(CHANNEL, "Arounus updates", NotificationManager.IMPORTANCE_DEFAULT))
    }

    private fun openIntent(context: Context, target: ChatNotificationTarget): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            data = Uri.Builder().scheme("arounus-open").authority("chat").appendPath(target.tag).build()
            putExtra("notification_url", target.openUrl)
            putExtra("notification_tag", target.tag)
        }
        return PendingIntent.getActivity(context, target.notificationId, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun replyAction(context: Context, target: ChatNotificationTarget): Notification.Action {
        val intent = Intent(context, NotificationReplyReceiver::class.java).apply {
            action = ACTION_REPLY
            data = target.replyUri()
        }
        // RemoteInput needs a mutable, explicit pending intent. The target itself is in its fixed URI.
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
        val pending = PendingIntent.getBroadcast(context, target.notificationId, intent, flags)
        val input = RemoteInput.Builder(REPLY_INPUT).setLabel("Write a reply").setAllowFreeFormInput(true).build()
        return Notification.Action.Builder(android.R.drawable.ic_menu_send, "Reply", pending)
            .addRemoteInput(input).setAllowGeneratedReplies(false).apply {
                if (Build.VERSION.SDK_INT >= 28) setSemanticAction(Notification.Action.SEMANTIC_ACTION_REPLY)
                if (Build.VERSION.SDK_INT >= 31) setAuthenticationRequired(true)
            }.build()
    }

    private fun publish(context: Context, target: ChatNotificationTarget, title: String, body: String,
                        allowReply: Boolean, update: Boolean) {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val open = openIntent(context, target)
        val redacted = Notification.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Arounus message").setContentText("Unlock to view your message.")
            .setContentIntent(open).setVisibility(Notification.VISIBILITY_PUBLIC).build()
        val builder = Notification.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title).setContentText(body).setStyle(Notification.BigTextStyle().bigText(body))
            .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(redacted)
            .setCategory(Notification.CATEGORY_MESSAGE).setAutoCancel(true).setContentIntent(open)
            .setOnlyAlertOnce(update)
        if (allowReply) builder.addAction(replyAction(context, target))
        runCatching { manager(context).notify(target.notificationId, builder.build()) }
    }

    @Synchronized fun initial(context: Context, target: ChatNotificationTarget, title: String, body: String, allowReply: Boolean) {
        if (replyStates.containsKey(target.tag)) return
        publish(context, target, title, body, allowReply, false)
    }

    @Synchronized fun preview(context: Context, target: ChatNotificationTarget, data: JSONObject) {
        if (replyStates.containsKey(target.tag)) return
        // Do not recreate a notification that the user already dismissed or opened.
        if (manager(context).activeNotifications.none { it.id == target.notificationId }) return
        val sender = data.optString("sender_name").trim().take(80)
        val group = data.optString("group_name").trim().take(60)
        val title = if (group.isNotBlank() && sender.isNotBlank()) "$group · $sender" else sender.ifBlank { target.title }
        val body = data.optString("content").trim().take(2000).ifBlank { target.genericBody }
        publish(context, target, title, body, true, true)
    }

    @Synchronized fun begin(context: Context, target: ChatNotificationTarget): Boolean {
        if (replyStates[target.tag] in setOf(1, 2)) return false
        remember(target.tag, 1)
        publish(context, target, target.title, "Sending reply...", false, true)
        return true
    }

    @Synchronized fun end(context: Context, target: ChatNotificationTarget, body: String, canRetry: Boolean) {
        remember(target.tag, if (canRetry) 0 else 2)
        publish(context, target, target.title, body, canRetry, true)
    }
}

/** Handles RemoteInput without starting an Activity or exposing a background receiver. */
class NotificationReplyReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ChatReplyNotifications.ACTION_REPLY) return
        val target = ChatNotificationTarget.fromUri(intent.data) ?: return
        val content = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(ChatReplyNotifications.REPLY_INPUT)?.toString()?.trim().orEmpty()
        if (content.isBlank()) return
        if (content.length > 2000) {
            ChatReplyNotifications.end(context, target, "Reply is too long. Use 2,000 characters or fewer.", true)
            return
        }
        if (context.getSystemService(KeyguardManager::class.java).isDeviceLocked) {
            ChatReplyNotifications.end(context, target, "Unlock your phone to reply.", true)
            return
        }
        val app = context.applicationContext
        if (!ChatReplyNotifications.begin(app, target)) return
        val pending = goAsync()
        thread(name = "arounus-notification-reply") {
            try {
                val result = NotificationReplyNetwork.reply(app, target, content)
                when {
                    result != null && result.code in 200..299 && (result.json?.optInt("id") ?: 0) > 0 ->
                        ChatReplyNotifications.end(app, target, "Reply sent", false)
                    result?.code == 401 -> ChatReplyNotifications.end(app, target, "Sign in to Arounus before replying.", false)
                    result?.code in listOf(403, 404) -> ChatReplyNotifications.end(app, target, "This conversation is no longer available for notification replies.", false)
                    else -> ChatReplyNotifications.end(app, target, "Reply not confirmed. Check your connection and try again.", true)
                }
            } catch (_: Exception) {
                ChatReplyNotifications.end(app, target, "Reply not confirmed. Try again.", true)
            } finally { pending.finish() }
        }
    }
}
