package com.arkly.next

import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.text.KeyboardOptions
import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.arkly.next.store.PlayKit
import com.arkly.next.store.Store
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.text.DateFormat
import java.util.Date
import java.util.UUID

/** Plain audio never stays in the cache: recordings and the copies made to play a stored note are removed at start and when their page closes (Decision 839). */
object VoiceFiles {
    fun purge(context: Context) { context.cacheDir.listFiles()?.filter { it.name.startsWith("rec-") || it.name.startsWith("play-") || it.name.startsWith("ring-") }?.forEach { it.delete() } }
    fun clock(ms: Int): String = (ms / 1000).let { "%d:%02d".format(it / 60, it % 60) }
}

@Suppress("DEPRECATION")
private fun newRecorder(context: Context) = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()

private fun open(file: File, earpiece: Boolean): MediaPlayer {
    val p = MediaPlayer()
    try {
        // A call stream follows the earpiece on every phone; the media stream does not.
        p.setAudioAttributes(AudioAttributes.Builder().setUsage(if (earpiece) AudioAttributes.USAGE_VOICE_COMMUNICATION else AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
        p.setDataSource(file.absolutePath)
        p.prepare()
    } catch (e: Exception) {
        p.release()
        throw e
    }
    return p
}

/** While [playing], gives the place in [player] every frame, so a bar moves without steps (Decision 932). */
@Composable
private fun Glide(playing: Boolean, player: MediaPlayer?, set: (Float) -> Unit) {
    LaunchedEffect(playing, player) {
        if (!playing || player == null) return@LaunchedEffect
        val length = runCatching { player.duration.toFloat() }.getOrDefault(0f)
        var shown = runCatching { player.currentPosition.toFloat() }.getOrDefault(0f)
        var last = withFrameMillis { it }
        while (true) {
            val now = withFrameMillis { it }
            val real = runCatching { player.currentPosition.toFloat() }.getOrNull() ?: break // released
            shown = PlayKit.glide(shown, real, (now - last).toFloat(), length)
            last = now
            set(shown)
        }
    }
}

/** Plays a file made by [source]. A copy it made is deleted when the player leaves the screen (a recording being previewed is not). */
@Composable
fun Player(copy: Boolean, source: suspend () -> File) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val route = remember { AudioRoute(context) }
    var earpiece by remember { mutableStateOf(VoiceSettings.earpiece(context)) } // for this player only
    var player by remember { mutableStateOf<MediaPlayer?>(null) }
    var file by remember { mutableStateOf<File?>(null) }
    var playing by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var position by remember { mutableFloatStateOf(0f) }
    var length by remember { mutableIntStateOf(0) }
    var dragged by remember { mutableStateOf<Float?>(null) }
    var error by remember { mutableStateOf("") }
    val gone = remember { booleanArrayOf(false) }
    DisposableEffect(Unit) { onDispose { gone[0] = true; player?.let { runCatching { it.release() } }; route.restore(); if (copy) file?.delete() } }
    Glide(playing, player) { position = it }

    suspend fun load(): MediaPlayer? {
        val made = withContext(Dispatchers.IO) { runCatching { val f = file ?: source().also { file = it }; open(f, earpiece) } }.getOrNull()
        if (made == null) { error = "This recording could not be played."; return null }
        if (gone[0]) { made.release(); if (copy) file?.delete(); return null } // the page was left while it loaded
        made.setOnCompletionListener { playing = false; position = 0f; it.seekTo(0); route.restore() }
        player = made
        length = made.duration
        return made
    }
    // Loaded on opening, so the length shows and the bar moves before the first Play. Not cancelled with the page: it cleans up itself.
    LaunchedEffect(Unit) { busy = true; withContext(NonCancellable) { load() }; busy = false }
    fun start(p: MediaPlayer) {
        if (earpiece && !route.earpiece()) {
            error = "This phone's earpiece could not be used."
            earpiece = false
            p.release(); player = null
            scope.launch { load()?.let { it.seekTo(position.toInt()); it.start(); playing = true } }
            return
        }
        p.start()
        playing = true
    }
    Column {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Button({
                val now = player
                if (playing) { now?.pause(); playing = false; route.restore() }
                else {
                    busy = true; error = ""
                    scope.launch { (now ?: load())?.let { start(it) }; busy = false }
                }
            }, enabled = !busy) { Text(if (playing) "Pause" else "Play") }
            Text("${VoiceFiles.clock((dragged ?: position).toInt())} / ${VoiceFiles.clock(length)}")
        }
        Slider(dragged ?: position, { dragged = it }, Modifier.fillMaxWidth(), enabled = player != null,
            valueRange = 0f..length.coerceAtLeast(1).toFloat(),
            onValueChangeFinished = { dragged?.let { position = it; player?.seekTo(it.toInt()) }; dragged = null })
        OutputChips(earpiece, !busy) { to ->
            earpiece = to; error = ""
            val old = player ?: return@OutputChips
            val was = playing
            val at = old.currentPosition
            playing = false; player = null; old.release(); route.restore()
            busy = true
            scope.launch {
                load()?.let { p -> p.seekTo(at); position = at.toFloat(); if (was) start(p) }
                busy = false
            }
        }
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
    }
}

// Record a voice note (current app, Decision 283): stop, then give it a name and keep it. The label is required.
@Composable
fun VoicePage(store: Store, done: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var phase by remember { mutableStateOf("idle") } // idle, recording, recorded
    var elapsed by remember { mutableLongStateOf(0L) }
    var error by remember { mutableStateOf("") }
    var noise by remember { mutableStateOf(VoiceSettings.noiseReduction(context)) }
    var label by remember { mutableStateOf("Voice note " + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date())) }
    var note by remember { mutableStateOf("") }
    var file by remember { mutableStateOf(Takes.create(context)) }
    var sure by remember { mutableStateOf(false) } // Discard waits for a second tap
    var saving by remember { mutableStateOf(false) }
    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var kept by remember { mutableLongStateOf(0L) } // how much of the take is on storage
    var allowed by remember { mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it }
    fun stop(): Boolean {
        val r = recorder ?: return false
        recorder = null
        val ok = runCatching { r.stop() }.isSuccess // a recording of no length fails here
        runCatching { r.release() }
        return ok
    }
    // Stops and puts the take in its file form, off the screen's thread.
    fun end() {
        stop()
        phase = "finishing"
        val take = file
        scope.launch {
            val made = withContext(Dispatchers.IO) { runCatching { Takes.finish(take) } }
            if (file != take) return@launch // discarded meanwhile
            made.fold({
                if (it == null) { phase = "idle"; error = "That was too short to keep." } else { file = it; phase = "recorded" }
            }, { phase = "idle"; file = Takes.create(context); error = "The recording could not be finished. It is tried again at the next start."; Takes.release(take) })
        }
    }
    // Discarding moves the take to Recently deleted and leaves a new, empty one.
    fun discard() {
        stop()
        Takes.keep(store, file, label.trim(), note.trim(), true)
        file = Takes.create(context); phase = "idle"; elapsed = 0; kept = 0; sure = false
    }
    val latest by rememberUpdatedState({
        stop()
        if (!saving) Takes.keep(store, file, "", note.trim(), false)
    })
    // The page or the app going away is not a discard: the take is kept as an Autosave note (as Decision 179).
    DisposableEffect(Unit) { onDispose { latest() } }
    // Android mutes the microphone of an app out of view, so the take stops there and waits to be saved.
    val owner = context as? ComponentActivity
    DisposableEffect(owner) {
        val watch = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP && phase == "recording") end()
        }
        owner?.lifecycle?.addObserver(watch)
        onDispose { owner?.lifecycle?.removeObserver(watch) }
    }
    LeaveGuard(phase != "idle", "Discard this recording?", "It moves to Recently deleted, where you can restore it.") { discard() }
    LaunchedEffect(phase) {
        val start = System.currentTimeMillis()
        while (phase == "recording") {
            elapsed = System.currentTimeMillis() - start
            // Each 10 s mark is shown as kept once half a second more has been forced to storage, the mark itself then being in.
            val mark = (elapsed - 500) / 10_000 * 10_000
            if (mark > kept && withContext(Dispatchers.IO) { Takes.sync(file) }) kept = mark
            delay(250)
        }
    }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (phase == "idle") {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Reduce background noise", Modifier.weight(1f))
                Switch(noise, { noise = it; VoiceSettings.setNoiseReduction(context, it) })
            }
            Text("Uses the phone's own noise suppression where it has one.", style = MaterialTheme.typography.bodySmall)
        }
        when (phase) {
            "idle" -> if (!allowed) Button({ ask.launch(Manifest.permission.RECORD_AUDIO) }) { Text("Allow the microphone") }
            else Button({
                error = ""
                val r = newRecorder(context)
                val started = runCatching {
                    r.setAudioSource(if (noise) MediaRecorder.AudioSource.VOICE_COMMUNICATION else MediaRecorder.AudioSource.MIC) // the phone's own suppression (Decision 281)
                    r.setOutputFormat(MediaRecorder.OutputFormat.AAC_ADTS)
                    r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                    r.setAudioEncodingBitRate(96_000); r.setAudioSamplingRate(44_100)
                    r.setOutputFile(file.absolutePath)
                    r.prepare(); r.start()
                }.isSuccess
                if (started) { recorder = r; elapsed = 0; kept = 0; phase = "recording" } else { runCatching { r.release() }; error = "The microphone could not be used. Another app may have it." }
            }) { Text("Start recording") }
            "recording" -> {
                Text(VoiceFiles.clock(elapsed.toInt()), style = MaterialTheme.typography.displaySmall)
                Text(if (kept > 0) "Kept up to ${VoiceFiles.clock(kept.toInt())}" else "Kept every 10 seconds", style = MaterialTheme.typography.bodySmall)
                Button({ end() }) { Text("Stop") }
                Text("Going back asks first.", style = MaterialTheme.typography.bodySmall)
            }
            "finishing" -> Text("Finishing the recording…")
            else -> {
                key(file) { Player(copy = false) { file } }
                if (sure) Text("It moves to Recently deleted, where you can restore it.", style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(label, { label = it }, Modifier.fillMaxWidth(), label = { Text("Name") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
                OutlinedTextField(note, { note = it }, Modifier.fillMaxWidth(), label = { Text("Note (optional)") }, minLines = 2, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button({
                        scope.launch {
                            saving = true
                            val ok = withContext(Dispatchers.IO) { runCatching { saveVoice(store, file, label.trim(), note.trim()) }.isSuccess }
                            if (ok) done() else { saving = false; error = "It could not be saved." }
                        }
                    }, enabled = label.isNotBlank() && !saving) { Text("Save") }
                    OutlinedButton({ if (sure) discard() else sure = true }, enabled = !saving) { Text(if (sure) "Tap again to discard" else "Discard") }
                }
            }
        }
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
    }
}

// The file is sealed into the Shelf first, then the row; a failure leaves neither (current app fields: extension, label, description).
internal fun saveVoice(store: Store, file: File, label: String, note: String, binned: Boolean = false): String = store.alone {
    val id = UUID.randomUUID().toString()
    val name = UUID.randomUUID().toString().replace("-", "")
    val now = System.currentTimeMillis()
    try {
        store.openFile(name).use { out -> file.inputStream().use { it.copyTo(out) } }
        store.keepFile(name)
        val entry = JSONObject().put("id", id).put("type", "voice").put("_category", "voice").put("label", label).put("extension", "m4a")
            .put("shelf_file", name).put("is_private", 0).put("created_at", now).put("updated_at", now)
        if (note.isNotEmpty()) entry.put("description", note)
        if (binned) entry.put("deleted_at", now)
        store.put(id, entry)
    } catch (e: Throwable) {
        store.deleteFile(name)
        throw e
    }
    file.delete()
    id
}

/** The stored recording of an entry, as a player. The plain copy it makes is deleted when the page closes. */
/** A plain copy of a stored recording, to play it. The caller deletes it. */
private fun playCopy(context: Context, store: Store, key: String): File {
    val e = store.alone { store.get(key) } ?: error("the entry is gone")
    val name = if (e.isNull("shelf_file")) "" else e.optString("shelf_file")
    require(name.isNotEmpty()) { "no recording" }
    val ext = if (e.isNull("extension")) "m4a" else e.optString("extension").ifEmpty { "m4a" }
    return File.createTempFile("play-", ".$ext", context.cacheDir).also { f -> f.outputStream().use { store.readFile(name, it) } }
}

@Composable
fun StoredVoice(store: Store, key: String) {
    val context = LocalContext.current.applicationContext
    Player(copy = true) { playCopy(context, store, key) }
}

// Playing from a list row (current app, Decision 931): one recording at a time, ended when the list is left.
class RowPlay(private val context: Context, private val store: Store, private val scope: CoroutineScope) {
    private val route = AudioRoute(context)
    var player by mutableStateOf<MediaPlayer?>(null)
        private set
    var position by mutableFloatStateOf(0f)
    var length by mutableIntStateOf(0)
        private set
    private var file: File? = null
    private var loading = false
    private var gone = false
    var key by mutableStateOf("")
        private set
    var playing by mutableStateOf(false)
        private set

    private fun say(text: String) = Toast.makeText(context, text, Toast.LENGTH_SHORT).show()

    // A player for [f] on the chosen output; the speaker when the earpiece cannot be used.
    private fun ready(f: File): MediaPlayer {
        var earpiece = VoiceSettings.earpiece(context)
        if (earpiece && !route.earpiece()) { say("This phone's earpiece could not be used."); earpiece = false }
        if (!earpiece) route.restore()
        return open(f, earpiece).also { p -> p.setOnCompletionListener { playing = false; position = 0f; it.seekTo(0); route.restore() } }
    }

    private fun start(p: MediaPlayer) {
        if (VoiceSettings.earpiece(context)) route.earpiece()
        p.start()
        playing = true
    }

    fun toggle(of: String) {
        if (loading) return
        val now = player
        if (of == key && now != null) {
            if (playing) { now.pause(); playing = false; route.restore() } else start(now)
            return
        }
        stop()
        loading = true
        scope.launch {
            withContext(NonCancellable) { // the copy is deleted even when the list is left meanwhile
                val made = withContext(Dispatchers.IO) { runCatching { playCopy(context, store, of) }.getOrNull() }
                val p = made?.let { f -> runCatching { ready(f) }.getOrNull() }
                loading = false
                if (p == null || gone) {
                    p?.release()
                    made?.delete()
                    route.restore()
                    if (!gone) say("This recording could not be played.")
                } else {
                    file = made
                    player = p
                    key = of
                    position = 0f
                    length = p.duration
                    start(p)
                }
            }
        }
    }

    /** The output was changed: the recording moves to it at once. */
    fun reroute() {
        val old = player ?: return
        val f = file ?: return
        val at = old.currentPosition
        val was = playing
        old.release()
        playing = false
        val made = runCatching { ready(f) }.getOrNull()
        player = made
        if (made == null) stop() else { made.seekTo(at); if (was) start(made) }
    }

    fun stop() {
        player?.let { runCatching { it.release() } }
        player = null
        file?.delete()
        file = null
        key = ""
        playing = false
        position = 0f
        length = 0
        route.restore()
    }

    fun leave() { gone = true; stop() }
}

@Composable
fun rememberRowPlay(store: Store): RowPlay {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    val play = remember { RowPlay(context, store, scope) }
    DisposableEffect(play) { onDispose { play.leave() } }
    Glide(play.playing, play.player) { play.position = it }
    return play
}
