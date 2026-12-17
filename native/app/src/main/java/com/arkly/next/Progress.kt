package com.arkly.next

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier

/** How far a long job is, by bytes, with the time left worked out from the pace so far. */
class Progress {
    var fraction by mutableFloatStateOf(-1f) // below zero: the size is not known
        private set
    var left by mutableStateOf("")
        private set
    private var began = 0L

    fun start() { began = System.currentTimeMillis(); fraction = -1f; left = "" }

    fun report(done: Long, total: Long) {
        if (total <= 0) return
        val now = (done.toFloat() / total).coerceIn(0f, 1f)
        if (now >= fraction && now - fraction < 0.01f && now < 1f) return // once per percent
        fraction = now
        val spent = System.currentTimeMillis() - began
        if (spent < 1000 || now < 0.05f) return // too early to guess
        val seconds = (spent * (1 - now) / now / 1000).toInt() + 1
        left = if (seconds < 60) "about $seconds s left" else "about ${(seconds + 59) / 60} min left"
    }
}

@Composable
fun ProgressLine(progress: Progress) {
    val at = progress.fraction
    if (at < 0) LinearProgressIndicator(Modifier.fillMaxWidth()) else {
        LinearProgressIndicator(progress = { at }, modifier = Modifier.fillMaxWidth())
        Text("${(at * 100).toInt()}% ${progress.left}", style = MaterialTheme.typography.bodySmall)
    }
}
