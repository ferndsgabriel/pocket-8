package com.pocket8.mesa

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.util.Log
import android.view.View
import android.view.WindowManager
import android.webkit.WebView
import android.webkit.WebViewClient
import java.security.KeyStore
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext

/** O projetor é o servidor: sobe HTTP (mesa) + HTTPS (celulares) e mostra a mesa em tela cheia. */
class MainActivity : Activity() {
    private val servers = mutableListOf<GameServer>()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        startServers()
        WebView.setWebContentsDebuggingEnabled(true)
        val web = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.userAgentString = settings.userAgentString + " Pocket8App"
            webViewClient = WebViewClient()
        }
        setContentView(web)
        web.loadUrl("http://127.0.0.1:${GameServer.HTTP_PORT}/")
    }

    private fun startServers() {
        runCatching { servers += GameServer(GameServer.HTTP_PORT, assets).apply { start(0, false) } }
            .onFailure { Log.e(TAG, "HTTP", it) }
        runCatching {
            val pass = "pocket8".toCharArray()
            val ks = KeyStore.getInstance("PKCS12").apply { assets.open("tls.p12").use { load(it, pass) } }
            val kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(ks, pass) }
            val ssl = SSLContext.getInstance("TLS").apply { init(kmf.keyManagers, null, null) }
            servers += GameServer(GameServer.HTTPS_PORT, assets).apply { makeSecure(ssl.serverSocketFactory, null); start(0, false) }
        }.onFailure { Log.e(TAG, "HTTPS", it) }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        @Suppress("DEPRECATION")
        if (hasFocus) window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
    }

    override fun onDestroy() {
        servers.forEach { it.stop() }
        super.onDestroy()
    }

    companion object { private const val TAG = "Pocket8" }
}
