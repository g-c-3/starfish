package com.arkly.next

import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.text.KeyboardOptions
import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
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
import com.arkly.next.store.Store
import kotlinx.coroutines.Dispatchers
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
    fun purge(context: Context) { context.cacheDir.listFiles()?.filter { it.name.startsWith("rec-") || it.name.startsWith("play-") }?.forEach { it.delete() } }
    fun clock(ms: Int): String = (ms / 1000).let { "%d:%02d".format(it / 60, it % 60) }
}

@Suppress("DEPRECATION")
private fun newRecorder(context: Context) = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else MediaRecorder()

/** Plays a file made by [source]. A copy it made is deleted when the player leaves the screen (a recording being previewed is not). */
@Composable
fun Player(copy: Boolean, source: suspend () -> File) {
    val scope = rememberCoroutineScope()
    var player by remember { mutableStateOf<MediaPlayer?>(null) }
    var file by remember { mutableStateOf<File?>(null) }
    var playing by remember { mutableStateOf(false) }
    var position by remember { mutableIntStateOf(0) }
    var length by remember { mutableIntStateOf(0) }
    var failed by remember { mutableStateOf(false) }
    DisposableEffect(Unit) { onDispose { player?.let { runCatching { it.release() } }; if (copy) file?.delete() } }
    LaunchedEffect(playing) { while (playing) { position = player?.currentPosition ?: 0; delay(250) } }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Button({
            scope.launch {
                if (player == null) {
                    val made = withContext(Dispatchers.IO) {
                        runCatching {
                            val f = source()
                            file = f
                            MediaPlayer().apply { setDataSource(f.absolutePath); prepare() }
                        }
                    }.getOrNull()
                    if (made == null) { failed = true; return@launch }
                    made.setOnCompletionListener { playing = false; position = 0; it.seekTo(0) }
                    player = made
                    length = made.duration
                }
                val p = player ?: return@launch
                if (playing) p.pause() else p.start()
                playing = !playing
            }
        }) { Text(if (playing) "Pause" else "Play") }
        Text("${VoiceFiles.clock(position)} / ${VoiceFiles.clock(length)}")
    }
    if (failed) Text("This recording could not be played.", color = MaterialTheme.colorScheme.error)
}

// Record a voice note (current app, Decision 283): stop, then give it a name and keep it. The label is required.
@Composable
fun VoicePage(store: Store, done: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var phase by remember { mutableStateOf("idle") } // idle, recording, recorded
    var elapsed by remember { mutableLongStateOf(0L) }
    var error by remember { mutableStateOf("") }
    var label by remember { mutableStateOf("Voice note " + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date())) }
    var note by remember { mutableStateOf("") }
    val file = remember { File(context.cacheDir, "rec-${UUID.randomUUID()}.m4a") }
    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var allowed by remember { mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it }
    fun stop(): Boolean {
        val r = recorder ?: return false
        recorder = null
        val ok = runCatching { r.stop() }.isSuccess // a recording of no length fails here
        runCatching { r.release() }
        return ok
    }
    // Leaving the page ends a recording in progress and removes what was not kept.
    DisposableEffect(Unit) { onDispose { stop(); file.delete() } }
    LaunchedEffect(phase) { val start = System.currentTimeMillis(); while (phase == "recording") { elapsed = System.currentTimeMillis() - start; delay(250) } }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        when (phase) {
            "idle" -> if (!allowed) Button({ ask.launch(Manifest.permission.RECORD_AUDIO) }) { Text("Allow the microphone") }
            else Button({
                error = ""
                val r = newRecorder(context)
                val started = runCatching {
                    r.setAudioSource(MediaRecorder.AudioSource.MIC)
                    r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                    r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                    r.setAudioEncodingBitRate(96_000); r.setAudioSamplingRate(44_100)
                    r.setOutputFile(file.absolutePath)
                    r.prepare(); r.start()
                }.isSuccess
                if (started) { recorder = r; elapsed = 0; phase = "recording" } else { runCatching { r.release() }; error = "The microphone could not be used. Another app may have it." }
            }) { Text("Start recording") }
            "recording" -> {
                Text(VoiceFiles.clock(elapsed.toInt()), style = MaterialTheme.typography.displaySmall)
                Button({ if (stop()) phase = "recorded" else { file.delete(); phase = "idle"; error = "That was too short to keep." } }) { Text("Stop") }
                Text("Going back discards the recording.", style = MaterialTheme.typography.bodySmall)
            }
            else -> {
                Player(copy = false) { file }
                OutlinedTextField(label, { label = it }, Modifier.fillMaxWidth(), label = { Text("Name") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
                OutlinedTextField(note, { note = it }, Modifier.fillMaxWidth(), label = { Text("Note (optional)") }, minLines = 2, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button({
                        scope.launch {
                            val ok = withContext(Dispatchers.IO) { runCatching { saveVoice(store, file, label.trim(), note.trim()) }.isSuccess }
                            if (ok) done() else error = "It could not be saved."
                        }
                    }, enabled = label.isNotBlank()) { Text("Save") }
                    OutlinedButton({ file.delete(); phase = "idle"; elapsed = 0 }) { Text("Discard") }
                }
            }
        }
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
    }
}

// The file is sealed into the Shelf first, then the row; a failure leaves neither (current app fields: extension, label, description).
private fun saveVoice(store: Store, file: File, label: String, note: String): String = store.alone {
    val id = UUID.randomUUID().toString()
    val name = UUID.randomUUID().toString().replace("-", "")
    val now = System.currentTimeMillis()
    try {
        store.openFile(name).use { out -> file.inputStream().use { it.copyTo(out) } }
        store.keepFile(name)
        val entry = JSONObject().put("id", id).put("type", "voice").put("_category", "voice").put("label", label).put("extension", "m4a")
            .put("shelf_file", name).put("is_private", 0).put("created_at", now).put("updated_at", now)
        if (note.isNotEmpty()) entry.put("description", note)
        store.put(id, entry)
    } catch (e: Throwable) {
        store.deleteFile(name)
        throw e
    }
    file.delete()
    id
}

/** The stored recording of an entry, as a player. The plain copy it makes is deleted when the page closes. */
@Composable
fun StoredVoice(store: Store, key: String) {
    val context = LocalContext.current.applicationContext
    Player(copy = true) {
        val e = store.alone { store.get(key) } ?: error("the entry is gone")
        val name = if (e.isNull("shelf_file")) "" else e.optString("shelf_file")
        require(name.isNotEmpty()) { "no recording" }
        val ext = if (e.isNull("extension")) "m4a" else e.optString("extension").ifEmpty { "m4a" }
        File.createTempFile("play-", ".$ext", context.cacheDir).also { f -> f.outputStream().use { store.readFile(name, it) } }
    }
}
