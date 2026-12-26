package com.arkly.next

import android.content.Context
import android.media.MediaDataSource
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.arkly.next.store.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.Executors

// The one player of stored recordings, shared by the lists and the recording's page, so opening a recording does not
// stop it (Decision 934). Each recording keeps its own place.
class Playback(private val context: Context, private val store: Store, private val scope: CoroutineScope) {
    private val route = AudioRoute(context)
    private var file: File? = null
    private var gone = false
    private val measuring = Mutex()

    var key by mutableStateOf("")
        private set
    var player by mutableStateOf<MediaPlayer?>(null)
        private set
    var playing by mutableStateOf(false)
        private set
    var loading by mutableStateOf(false)
        private set
    var position by mutableFloatStateOf(0f) // of the recording in the player
    var earpiece by mutableStateOf(VoiceSettings.earpiece(context))
        private set
    private val places = mutableStateMapOf<String, Int>()
    private val lengths = mutableStateMapOf<String, Int>()

    /** Recordings played since the voice pages were entered: their boxes carry the fill. */
    val lit = mutableStateMapOf<String, Boolean>()
    /** Those whose fill has already swept in. */
    val swept = HashSet<String>()

    fun length(id: String) = lengths[id] ?: 0
    fun place(id: String): Float = if (id == key && player != null) position else (places[id] ?: 0).toFloat()

    private fun say(text: String) = Toast.makeText(context, text, Toast.LENGTH_SHORT).show()

    private fun save(id: String) {
        val state = PlayKit.State(places[id] ?: 0, lengths[id] ?: 0)
        saves.execute { runCatching { store.savePlayState(id, state) } }
    }

    private fun remember(id: String, at: Int) {
        places[id] = at
        save(id)
    }

    /** Writes where the current recording is, for a closed app. */
    fun keep() { if (player != null) remember(key, position.toInt()) }

    private suspend fun read(id: String) {
        if (id in places) return
        val state = withContext(Dispatchers.IO) { runCatching { store.playState(id) }.getOrNull() } ?: return
        if (id !in places) places[id] = state.place
        if (id !in lengths && state.length > 0) lengths[id] = state.length
    }

    /** Fills in the place and length of a recording shown; the length is read once, from memory, and kept. */
    suspend fun know(id: String) {
        read(id)
        if (id in lengths) return
        measuring.withLock { // one recording in memory at a time
            if (id in lengths) return
            val ms = withContext(Dispatchers.IO) { runCatching { measure(store.recording(id)!!) }.getOrDefault(0) }
            if (ms > 0) {
                lengths[id] = ms
                if (id !in places) places[id] = 0
                save(id)
            }
        }
    }

    private fun measure(bytes: ByteArray): Int {
        val source = object : MediaDataSource() {
            override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
                if (position >= bytes.size) return -1
                val n = minOf(size, bytes.size - position.toInt())
                bytes.copyInto(buffer, offset, position.toInt(), position.toInt() + n)
                return n
            }
            override fun getSize() = bytes.size.toLong()
            override fun close() {}
        }
        val m = MediaMetadataRetriever()
        return try {
            m.setDataSource(source)
            m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toInt() ?: 0
        } finally { m.release() }
    }

    // A player for [f] on the chosen output; the speaker when the earpiece cannot be used.
    private fun ready(f: File, id: String): MediaPlayer {
        if (earpiece && !route.earpiece()) { say("This phone's earpiece could not be used."); earpiece = false }
        if (!earpiece) route.restore()
        return open(f, earpiece).also { p ->
            p.setOnCompletionListener { playing = false; position = 0f; it.seekTo(0); route.restore(); remember(id, 0) }
        }
    }

    private fun start(p: MediaPlayer) {
        if (earpiece) route.earpiece()
        p.start()
        playing = true
    }

    fun pause() {
        if (!playing) return
        player?.let { it.pause(); position = it.currentPosition.toFloat() }
        playing = false
        route.restore()
        keep()
    }

    fun toggle(id: String) {
        if (loading) return
        val now = player
        if (id == key && now != null) {
            if (playing) pause() else { lit[id] = true; start(now) }
            return
        }
        stop()
        loading = true
        earpiece = VoiceSettings.earpiece(context)
        scope.launch {
            withContext(NonCancellable) { // the plain copy is deleted even when the screen is gone meanwhile
                read(id)
                val made = withContext(Dispatchers.IO) { runCatching { playCopy(context, store, id) }.getOrNull() }
                val p = made?.let { f -> runCatching { ready(f, id) }.getOrNull() }
                loading = false
                if (p == null || gone) {
                    p?.release()
                    made?.delete()
                    route.restore()
                    if (!gone) say("This recording could not be played.")
                } else {
                    file = made
                    lengths[id] = p.duration
                    val at = PlayKit.resume(places[id] ?: 0, p.duration)
                    if (at > 0) p.seekTo(at)
                    position = at.toFloat()
                    key = id
                    player = p
                    lit[id] = true
                    start(p)
                }
            }
        }
    }

    fun seek(id: String, to: Int) {
        if (id == key) player?.let { it.seekTo(to); position = to.toFloat() }
        remember(id, to)
    }

    /** The output of what is playing, moved at once. */
    fun output(toEarpiece: Boolean) {
        earpiece = toEarpiece
        val old = player ?: return
        val f = file ?: return
        val at = old.currentPosition
        val was = playing
        old.release()
        playing = false
        val made = runCatching { ready(f, key) }.getOrNull()
        player = made
        if (made == null) stop() else { made.seekTo(at); if (was) start(made) }
    }

    fun stop() {
        keep()
        player?.let { runCatching { it.release() } }
        player = null
        file?.delete()
        file = null
        key = ""
        playing = false
        position = 0f
        route.restore()
    }

    /** The voice pages were left: playing ends and the fills go; the places stay. */
    fun leave() {
        stop()
        lit.clear()
        swept.clear()
    }

    fun close() { gone = true; stop() }

    companion object {
        private val saves = Executors.newSingleThreadExecutor() // writes in the order made, and past the screen
    }
}

@Composable
fun rememberPlayback(store: Store): Playback {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val play = remember { Playback(context.applicationContext, store, scope) }
    DisposableEffect(play) {
        val owner = context as? ComponentActivity
        val watch = object : DefaultLifecycleObserver {
            override fun onStop(owner: LifecycleOwner) = play.keep()
        }
        owner?.lifecycle?.addObserver(watch)
        onDispose { owner?.lifecycle?.removeObserver(watch); play.close() }
    }
    Glide(play.playing, play.player) { play.position = it }
    // A swiped-away app gets no notice: the place is written as it plays.
    LaunchedEffect(play.playing) { while (play.playing) { delay(2000); play.keep() } }
    return play
}

/** The player on a recording's page: the same one the list uses. */
@Composable
fun StoredVoice(play: Playback, id: String) {
    var dragged by remember(id) { mutableStateOf<Float?>(null) }
    LaunchedEffect(id) {
        if (play.key.isNotEmpty() && play.key != id) play.pause() // another recording's page
        play.know(id)
    }
    val length = play.length(id)
    val at = dragged ?: play.place(id)
    val on = play.playing && play.key == id
    Column {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Button({ play.toggle(id) }, enabled = !play.loading) { Text(if (on) "Pause" else "Play") }
            Text("${VoiceFiles.clock(at.toInt())} / ${VoiceFiles.clock(length)}")
        }
        Slider(at, { dragged = it }, Modifier.fillMaxWidth(), enabled = length > 0, valueRange = 0f..length.coerceAtLeast(1).toFloat(),
            onValueChangeFinished = { dragged?.let { play.seek(id, it.toInt()) }; dragged = null })
        OutputChips(if (play.key == id) play.earpiece else VoiceSettings.earpiece(LocalContext.current), !play.loading) { play.output(it) }
    }
}
