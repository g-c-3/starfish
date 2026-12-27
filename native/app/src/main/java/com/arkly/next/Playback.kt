package com.arkly.next

import android.content.Context
import android.media.MediaDataSource
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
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
    /** A finished recording's fill and slider are moving back to the start before it plays again (Decision 935). */
    var rewinding by mutableStateOf(false)
        private set
    private var rewinds = 0 // raised to drop a rewind under way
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

    /** The kept place and length, without opening the recording. */
    suspend fun read(id: String) {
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
            // It rests at the end, full, until played again.
            p.setOnCompletionListener { playing = false; position = it.duration.toFloat(); route.restore(); remember(id, it.duration) }
        }
    }

    private fun start(p: MediaPlayer) {
        if (earpiece) route.earpiece()
        p.start()
        playing = true
    }

    private fun dropRewind() {
        rewinds++
        rewinding = false
    }

    // Back to the start, quickly and smoothly, then play: unless something else was asked for meanwhile.
    private suspend fun rewind(id: String) {
        val turn = ++rewinds
        rewinding = true
        animate(position, 0f, animationSpec = tween(REWIND_MS, easing = FastOutSlowInEasing)) { at, _ -> if (turn == rewinds) position = at }
        if (turn != rewinds) return
        rewinding = false
        val p = player
        if (p != null && key == id) { p.seekTo(0); position = 0f; start(p) }
    }

    fun pause() {
        if (rewinding) { dropRewind(); keep(); return }
        if (!playing) return
        player?.let { it.pause(); position = it.currentPosition.toFloat() }
        playing = false
        route.restore()
        keep()
    }

    /** [onPage]: the recording's page always shows where it rests; a list row only once its box is filled. */
    fun toggle(id: String, onPage: Boolean = false) {
        if (loading || rewinding) return
        val now = player
        if (id == key && now != null) {
            if (playing) pause() else {
                lit[id] = true
                if (PlayKit.ended(position.toInt(), now.duration)) scope.launch { rewind(id) } else start(now)
            }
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
                    val left = places[id] ?: 0
                    val back = PlayKit.ended(left, p.duration) && (onPage || id in lit) // the end is on screen: move back from it
                    val at = PlayKit.resume(left, p.duration)
                    if (at > 0) p.seekTo(at)
                    position = if (back) p.duration.toFloat() else at.toFloat()
                    key = id
                    player = p
                    lit[id] = true
                    if (back) rewind(id) else start(p)
                }
            }
        }
    }

    fun seek(id: String, to: Int) {
        if (id == key) { dropRewind(); player?.let { it.seekTo(to); position = to.toFloat() } }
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
        if (made == null) stop() else { made.seekTo(if (rewinding) 0 else at); if (was) start(made) }
    }

    fun stop() {
        keep() // before a rewind is dropped: the place is what is on screen
        dropRewind()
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
        private const val REWIND_MS = 450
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
fun StoredVoice(play: Playback, id: String, shown: Boolean = true) {
    var dragged by remember(id) { mutableStateOf<Float?>(null) }
    // A page only sliding past pauses nothing and opens no recording.
    LaunchedEffect(id, shown, play.key) {
        if (!shown) { play.read(id); return@LaunchedEffect }
        if (play.key.isNotEmpty() && play.key != id) play.pause() // another recording's page
        play.know(id)
    }
    val length = play.length(id)
    val at = dragged ?: play.place(id)
    val on = (play.playing || play.rewinding) && play.key == id
    Column {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Button({ play.toggle(id, onPage = true) }, enabled = !play.loading) { Text(if (on) "Pause" else "Play") }
            Text("${VoiceFiles.clock(at.toInt())} / ${VoiceFiles.clock(length)}")
        }
        Slider(at, { dragged = it }, Modifier.fillMaxWidth(), enabled = length > 0, valueRange = 0f..length.coerceAtLeast(1).toFloat(),
            onValueChangeFinished = { dragged?.let { play.seek(id, it.toInt()) }; dragged = null })
        OutputChips(if (play.key == id) play.earpiece else VoiceSettings.earpiece(LocalContext.current), !play.loading) { play.output(it) }
    }
}
