package com.pocket8.mesa

import android.content.res.AssetManager
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import fi.iki.elonen.NanoHTTPD
import fi.iki.elonen.NanoHTTPD.IHTTPSession
import fi.iki.elonen.NanoHTTPD.Response
import fi.iki.elonen.NanoWSD
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.io.InputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

// Mesmo protocolo do server.js (Node): 1 mesa + até 2 celulares, por WebSocket ou SSE.

abstract class Conn(val kind: String) {
    var slot = -1
    abstract fun send(json: String)
}

object Hub {
    private class Player(val conn: Conn, val id: String, val name: String)

    private var table: Conn? = null
    private var lastState: String? = null
    private val players = arrayOfNulls<Player>(2)

    private fun isPlayer(c: Conn) = c.slot >= 0 && players[c.slot]?.conn === c

    private fun notifyTable() {
        val list = JSONArray()
        players.forEach { list.put(it?.let { p -> JSONObject().put("name", p.name) } ?: JSONObject.NULL) }
        table?.send(JSONObject().put("t", "players").put("list", list).toString())
    }

    @Synchronized
    fun message(c: Conn, raw: String) {
        val m = try { JSONObject(raw) } catch (e: Exception) { return }
        val t = m.optString("t")
        when {
            t == "hello" && m.optString("role") == "table" -> { table = c; notifyTable() }
            t == "hello" -> join(c, m.optString("id"), m.optString("name"))
            c === table -> if (t == "state") { lastState = raw; players.forEach { it?.conn?.send(raw) } }
            isPlayer(c) -> table?.send(m.put("p", c.slot).toString())
        }
    }

    @Synchronized
    fun join(c: Conn, id: String, name: String) {
        var slot = players.indexOfFirst { it?.id == id }          // reconexão do mesmo celular
        if (slot < 0) slot = players.indexOfFirst { it == null }
        if (slot < 0) return c.send("""{"t":"full"}""")
        players[slot] = Player(c, id, name.ifBlank { "Jogador ${slot + 1}" }.take(16))
        c.slot = slot
        c.send("""{"t":"welcome","slot":$slot}""")
        lastState?.let(c::send)
        notifyTable()
    }

    @Synchronized
    fun leave(c: Conn) {
        if (table === c) table = null
        if (isPlayer(c)) { players[c.slot] = null; notifyTable() }
    }
}

class WsConn(handshake: IHTTPSession) : NanoWSD.WebSocket(handshake) {
    private val conn = object : Conn("ws") {
        override fun send(json: String) { try { this@WsConn.send(json) } catch (e: Exception) { } }
    }
    override fun onOpen() {}
    override fun onClose(code: NanoWSD.WebSocketFrame.CloseCode?, reason: String?, initiatedByRemote: Boolean) = Hub.leave(conn)
    override fun onMessage(message: NanoWSD.WebSocketFrame) = Hub.message(conn, message.textPayload)
    override fun onPong(pong: NanoWSD.WebSocketFrame?) {}
    override fun onException(exception: IOException?) = Hub.leave(conn)
}

/** Celular em modo compatível (iPhone): recebe por SSE, envia por POST. */
class SseConn(private val id: String, private val registry: ConcurrentHashMap<String, SseConn>) : Conn("http") {
    private val queue = LinkedBlockingQueue<ByteArray>()
    @Volatile private var closed = false

    override fun send(json: String) { if (!closed) queue.offer("data: $json\n\n".toByteArray()) }

    // Corpo "infinito" da resposta: lê da fila; sem novidade em 15 s manda um keep-alive.
    val stream = object : InputStream() {
        private var cur = ByteArray(0)
        private var pos = 0
        override fun read(): Int { val b = ByteArray(1); return if (read(b, 0, 1) < 0) -1 else b[0].toInt() and 0xff }
        override fun read(b: ByteArray, off: Int, len: Int): Int {
            while (pos >= cur.size) {
                if (closed) return -1
                cur = queue.poll(15, TimeUnit.SECONDS) ?: ":\n\n".toByteArray()
                pos = 0
            }
            val n = minOf(len, cur.size - pos)
            System.arraycopy(cur, pos, b, off, n)
            pos += n
            return n
        }
        override fun close() {
            if (closed) return
            closed = true
            registry.remove(id, this@SseConn)
            Hub.leave(this@SseConn)
        }
    }
}

class GameServer(port: Int, private val assets: AssetManager) : NanoWSD(port) {
    override fun openWebSocket(handshake: IHTTPSession): WebSocket = WsConn(handshake)
    override fun useGzipWhenAccepted(r: Response) = false

    override fun serveHttp(session: IHTTPSession): Response = try {
        when (session.uri) {
            "/info" -> text("application/json", JSONObject().put("url", controllerUrl()).toString())
            "/qr.svg" -> text("image/svg+xml", qrSvg(controllerUrl()))
            "/sse" -> sse(session)
            "/msg" -> msg(session)
            else -> asset(ALIAS[session.uri] ?: session.uri.trimStart('/'))
        }
    } catch (e: Exception) {
        NanoHTTPD.newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "404")
    }

    private fun text(mime: String, body: String) = NanoHTTPD.newFixedLengthResponse(Response.Status.OK, mime, body)

    private fun asset(path: String): Response {
        require(!path.contains(".."))
        val bytes = assets.open("www/$path").use { it.readBytes() }
        val mime = MIME[path.substringAfterLast('.')] ?: "application/octet-stream"
        return NanoHTTPD.newFixedLengthResponse(Response.Status.OK, mime, bytes.inputStream(), bytes.size.toLong())
    }

    @Suppress("DEPRECATION")
    private fun sse(s: IHTTPSession): Response {
        val id = s.parms["id"].orEmpty()
        val conn = SseConn(id, sseConns)
        sseConns[id] = conn
        Hub.join(conn, id, s.parms["name"].orEmpty())
        return NanoHTTPD.newChunkedResponse(Response.Status.OK, "text/event-stream", conn.stream)
            .apply { addHeader("Cache-Control", "no-cache") }
    }

    private fun msg(s: IHTTPSession): Response {
        val body = HashMap<String, String>()
        s.parseBody(body)
        val raw = body["postData"].orEmpty()
        sseConns[JSONObject(raw).optString("id")]?.let { Hub.message(it, raw) }
        return NanoHTTPD.newFixedLengthResponse(Response.Status.NO_CONTENT, "text/plain", "")
    }

    companion object {
        const val HTTP_PORT = 3000
        const val HTTPS_PORT = 3443
        private val sseConns = ConcurrentHashMap<String, SseConn>()
        private val ALIAS = mapOf("/" to "index.html", "/controller" to "controller.html")
        private val MIME = mapOf(
            "html" to "text/html; charset=utf-8", "js" to "text/javascript; charset=utf-8", "css" to "text/css",
            "svg" to "image/svg+xml", "png" to "image/png", "json" to "application/json",
        )

        /** IP do projetor na rede (Wi-Fi > hotspot > cabo). */
        fun lanIp(): String {
            val addrs = NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
                .filter { it.isUp && !it.isLoopback }
                .flatMap { ni -> ni.inetAddresses.toList().filterIsInstance<Inet4Address>().map { ni.name to it.hostAddress.orEmpty() } }
            fun score(n: String) = when {
                n.startsWith("wlan") -> 0
                n.startsWith("ap") || n.startsWith("swlan") -> 1
                n.startsWith("eth") -> 2
                else -> 3
            }
            return addrs.minByOrNull { score(it.first) }?.second ?: "127.0.0.1"
        }

        fun controllerUrl() = "https://${lanIp()}:$HTTPS_PORT/controller"

        fun qrSvg(text: String): String {
            val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0)
            val sb = StringBuilder("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 ${m.width} ${m.height}\" shape-rendering=\"crispEdges\">")
            sb.append("<rect width=\"100%\" height=\"100%\" fill=\"#fff\"/><path d=\"")
            for (y in 0 until m.height) for (x in 0 until m.width) if (m.get(x, y)) sb.append("M$x ${y}h1v1h-1z")
            return sb.append("\"/></svg>").toString()
        }
    }
}
