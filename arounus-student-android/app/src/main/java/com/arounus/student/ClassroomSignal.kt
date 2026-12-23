package com.arounus.student

import android.os.Handler
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** Mirrors the learner website's signalling channel while LiveKit carries audio and video. */
internal class ClassroomSignal(private val handler: Handler, private val onEvent: (JSONObject) -> Unit) {
    private val client = OkHttpClient.Builder().pingInterval(20, TimeUnit.SECONDS).build()
    private var socket: WebSocket? = null
    private var roomCode = ""
    private var studentToken = ""
    private var authenticated = false
    private val retry = Runnable { connect() }

    fun start(room: String, token: String) {
        stop()
        roomCode = room
        studentToken = token
        connect()
    }

    private fun connect() {
        if (socket != null || roomCode.isBlank() || studentToken.isBlank()) return
        val token = studentToken
        val request = Request.Builder().url("wss://arounus.com/ws/live/$roomCode").build()
        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                handler.post {
                    if (socket === webSocket) webSocket.send(JSONObject().put("role", "student").put("token", token).toString())
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val value = runCatching { JSONObject(text) }.getOrNull() ?: return
                handler.post {
                    if (socket !== webSocket) return@post
                    if (value.optString("type") == "welcome") authenticated = true
                    onEvent(value)
                }
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { webSocket.close(code, null) }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = disconnected(webSocket)
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = disconnected(webSocket)
        })
    }

    private fun disconnected(previous: WebSocket) {
        handler.post {
            if (socket !== previous) return@post
            socket = null
            authenticated = false
            if (roomCode.isNotBlank()) handler.postDelayed(retry, 2500)
        }
    }

    fun send(event: JSONObject) = authenticated && socket?.send(event.toString()) == true

    fun stop() {
        handler.removeCallbacks(retry)
        val previous = socket
        socket = null
        roomCode = ""
        studentToken = ""
        authenticated = false
        previous?.close(1000, null)
    }

    fun destroy() {
        stop()
        client.dispatcher.executorService.shutdown()
        client.connectionPool.evictAll()
    }
}
