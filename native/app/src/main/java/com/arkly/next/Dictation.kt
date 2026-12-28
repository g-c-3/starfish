@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Close
import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.LocaleList
import android.os.Looper
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.arkly.next.store.SpeechKit
import kotlinx.coroutines.delay

// Voice to text for a note (current app, Decisions 411 to 413; Decision 930). The phone's own recognizer sends the voice to
// Google's speech service while it runs; the app makes no request and keeps no audio.
class NoteMic(private val app: Context) {
    private val prefs = app.getSharedPreferences("dictation", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var rounds = SpeechKit.Rounds()

    var open by mutableStateOf(false)
    var choosing by mutableStateOf(false)
    var told by mutableStateOf(prefs.getBoolean("notice", false))
        private set
    var listening by mutableStateOf(false)
        private set
    var status by mutableStateOf("Ready")
        private set
    var message by mutableStateOf("")
    var level by mutableFloatStateOf(0f)
        private set
    var recent by mutableStateOf(prefs.getString("recent", "")!!.split(' ').filter { it in SpeechKit.LANGS })
        private set
    var language by mutableStateOf(SpeechKit.start(recent, LocaleList.getDefault().let { l -> (0 until l.size()).map { l[it].toLanguageTag() } }))
    var newLine by mutableStateOf(prefs.getBoolean("new_line", false))
        private set

    /** The note being written, with its cursor. */
    var field by mutableStateOf(TextFieldValue(""))
    var write: (String) -> Unit = {}

    fun accept() { told = true; prefs.edit().putBoolean("notice", true).apply() }
    fun toggleNewLine() { newLine = !newLine; prefs.edit().putBoolean("new_line", newLine).apply() }

    fun start() {
        if (listening) return
        message = ""
        if (!SpeechRecognizer.isRecognitionAvailable(app)) { message = SpeechKit.message("device"); return }
        recent = (listOf(language) + (recent - language)).take(5)
        prefs.edit().putString("recent", recent.joinToString(" ")).apply()
        rounds = SpeechKit.Rounds()
        listening = true
        status = "Listening"
        round()
    }

    fun stop() {
        if (!listening || !rounds.active) return
        rounds.active = false
        status = "Finishing"
        main.removeCallbacksAndMessages(null) // a retry that was waiting
        recognizer?.stopListening()
        main.postDelayed({ end("") }, SpeechKit.GUARD_MS) // the last phrase arrives first; this guards a silent recognizer
    }

    fun close() { stop(); open = false }

    /** Ends at once: the page or the app is left. */
    fun end(reason: String) {
        main.removeCallbacksAndMessages(null)
        recognizer?.let { it.cancel(); it.destroy() }
        recognizer = null
        listening = false
        level = 0f
        status = if (reason == "network") "Stopped" else "Ready"
        if (reason.isNotEmpty()) message = SpeechKit.message(reason)
    }

    private fun next(step: SpeechKit.Next): Unit = when (step) {
        is SpeechKit.Next.Again -> round()
        is SpeechKit.Next.Later -> { main.postDelayed({ if (listening && rounds.active) round() }, SpeechKit.RETRY_MS); Unit }
        is SpeechKit.Next.Stop -> end(step.reason)
    }

    // One recognition: it ends after a pause, and the next starts while the Mic is on.
    private fun round() {
        recognizer?.let { it.cancel(); it.destroy() }
        try {
            val r = SpeechRecognizer.createSpeechRecognizer(app)
            recognizer = r
            r.setRecognitionListener(object : RecognitionListener {
                private fun mine() = recognizer === r
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
                override fun onRmsChanged(rmsdB: Float) { if (mine()) level = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f) }
                override fun onPartialResults(partial: Bundle?) {
                    if (mine() && !partial?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().isNullOrEmpty()) rounds.heard()
                }
                override fun onResults(results: Bundle?) {
                    if (!mine()) return
                    val phrase = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
                    if (phrase.isNotEmpty()) {
                        rounds.heard()
                        val (text, at) = SpeechKit.insert(field.text, field.selection.start, field.selection.end, phrase, newLine)
                        field = TextFieldValue(text, TextRange(at))
                        write(text)
                    }
                    next(rounds.ended(SystemClock.elapsedRealtime()))
                }
                override fun onError(error: Int) {
                    if (!mine()) return
                    val reason = SpeechKit.reason(error)
                    next(if (reason == null) rounds.ended(SystemClock.elapsedRealtime()) else rounds.failed(reason))
                }
            })
            rounds.began(SystemClock.elapsedRealtime())
            r.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1))
        } catch (e: Exception) {
            end("start")
        }
    }
}

/** Held by the page, outside the steps it moves between, so the panel and the cursor last. Ends when the page or app is left. */
@Composable
fun rememberMic(): NoteMic {
    val context = LocalContext.current
    val mic = remember { NoteMic(context.applicationContext) }
    DisposableEffect(mic) {
        val owner = context as? ComponentActivity
        val watch = object : DefaultLifecycleObserver {
            override fun onStop(owner: LifecycleOwner) { if (mic.listening) mic.end("") }
        }
        owner?.lifecycle?.addObserver(watch)
        onDispose { owner?.lifecycle?.removeObserver(watch); mic.end("") }
    }
    return mic
}

/** The note's text, keeping the cursor so dictated words go where it stands. */
@Composable
fun NoteField(mic: NoteMic, value: String, change: (String) -> Unit, label: String, minLines: Int) {
    mic.write = change
    if (mic.field.text != value) mic.field = TextFieldValue(value, TextRange(value.length))
    OutlinedTextField(mic.field, { mic.field = it; change(it.text) }, Modifier.fillMaxWidth(), label = { Text(label) }, minLines = minLines,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
}

@Composable
fun MicButton(mic: NoteMic, small: Boolean = false) {
    val keyboard = LocalSoftwareKeyboardController.current
    val press: () -> Unit = { if (mic.open) mic.close() else { mic.open = true; keyboard?.hide() } }
    if (small) OutlinedIconButton(press) { Icon(Icons.Rounded.Mic, "Mic") }
    else OutlinedButton(press) {
        Icon(Icons.Rounded.Mic, null)
        Spacer(Modifier.width(8.dp))
        Text("Mic")
    }
}

@Composable
fun DictationPanel(mic: NoteMic) {
    val context = LocalContext.current
    val density = LocalDensity.current
    var seconds by remember { mutableIntStateOf(0) }
    LaunchedEffect(mic.listening) { seconds = 0; while (mic.listening) { delay(1000); seconds++ } }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { yes ->
        if (yes) mic.start() else mic.message = "Dictation needs the microphone"
    }
    BackHandler(mic.open) { mic.close() }
    AnimatedVisibility(mic.open, enter = pageMotion(true, density).targetContentEnter, exit = pageMotion(false, density).initialContentExit) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (!mic.told) {
                    Text("Dictation uses Google", style = MaterialTheme.typography.titleMedium)
                    Text("Your voice is sent to Google's speech service while you dictate. Arkly keeps no audio.")
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Button({ mic.accept() }) { Text("Continue") }
                        TextButton({ mic.close() }) { Text("Cancel") }
                    }
                } else {
                    FixedText {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Dictation · ${mic.status} · ${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                            IconButton({ mic.close() }) { Icon(Icons.Rounded.Close, "Close") }
                        }
                    }
                    LinearProgressIndicator({ mic.level }, Modifier.fillMaxWidth(), drawStopIndicator = {}) // no end dot: it reads as a level
                    // Language, Start and New line share one line: the language by its short code, Start with the room left (Decision 955).
                    val screen = LocalConfiguration.current
                    val tight = screen.screenWidthDp < 340 || screen.fontScale > 1.15f
                    FixedText {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            val spoken = SpeechKit.name(mic.language)
                            TextButton({ mic.choosing = true }, Modifier.semantics { contentDescription = "Language: $spoken" }, enabled = !mic.listening, contentPadding = PaddingValues(horizontal = 4.dp)) {
                                Text(mic.language.substringBefore('-').uppercase(java.util.Locale.ROOT) + " ▾", maxLines = 1, style = MaterialTheme.typography.labelMedium)
                            }
                            Button({
                                if (mic.listening) mic.stop()
                                else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) mic.start()
                                else ask.launch(Manifest.permission.RECORD_AUDIO)
                            }, Modifier.weight(1f).heightIn(min = 52.dp), contentPadding = PaddingValues(horizontal = 8.dp)) {
                                // Short of room, the word alone: beside the icon it was cut off.
                                if (!tight) {
                                    Icon(if (mic.listening) Icons.Rounded.Stop else Icons.Rounded.Mic, null)
                                    Spacer(Modifier.width(8.dp))
                                }
                                Text(if (mic.listening) "Stop" else "Start", maxLines = 1, style = MaterialTheme.typography.titleMedium)
                            }
                            FilterChip(mic.newLine, { mic.toggleNewLine() }, { Text("New line") })
                        }
                    }
                }
                if (mic.message.isNotEmpty()) Text(mic.message, color = MaterialTheme.colorScheme.error)
            }
        }
    }
}

/** The language choice, a step inside the page: the last five used, then all. */
@Composable
fun LanguageList(mic: NoteMic) {
    var search by remember { mutableStateOf("") }
    val all = remember { SpeechKit.LANGS.map { Triple(it, SpeechKit.name(it), SpeechKit.ownName(it)) }.sortedBy { it.second } }
    val needle = search.trim()
    fun match(t: Triple<String, String, String>) = needle.isEmpty() || listOf(t.first, t.second, t.third).any { it.contains(needle, ignoreCase = true) }
    val recent = mic.recent.mapNotNull { tag -> all.firstOrNull { it.first == tag } }.filter(::match)
    val rest = all.filter(::match)
    OutlinedTextField(search, { search = it }, Modifier.fillMaxWidth(), label = { Text("Search languages") }, singleLine = true)
    @Composable
    fun rows(title: String, list: List<Triple<String, String, String>>) {
        if (list.isEmpty()) return
        Text(title, style = MaterialTheme.typography.titleMedium)
        list.forEach { (tag, name, own) ->
            TextButton({ mic.language = tag; mic.choosing = false }, Modifier.fillMaxWidth()) {
                Text((if (tag == mic.language) "✓ " else "") + name + if (own.isEmpty()) "" else "  ·  $own", Modifier.fillMaxWidth())
            }
        }
    }
    rows("Recent", recent)
    rows("All languages", rest)
    if (rest.isEmpty()) Text("No language matches")
}
