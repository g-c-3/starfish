package com.arkly.next

import androidx.activity.ComponentActivity
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.arkly.next.store.NoteStyleKit
import com.arkly.next.store.Store
import com.arkly.next.store.bin
import com.arkly.next.store.change
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

// One writer for every note page, in the order asked; it outlives the page, so the last change is written after Back.
@OptIn(ExperimentalCoroutinesApi::class)
private val writer = CoroutineScope(Dispatchers.IO.limitedParallelism(1) + SupervisorJob())

private class Draft(val text: String, val marks: IntArray, val at: Int)

/** A note's page: the Title, the text with its styles, saved as it is typed (current app, Decisions 303 to 309; native, 943). */
@Composable
fun NotePage(store: Store, id: String?, back: () -> Unit, changed: () -> Unit, deleted: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val mic = rememberMic()
    var key by rememberSaveable { mutableStateOf(id.orEmpty()) } // a new note gets its id at its first save
    var ready by remember { mutableStateOf(false) }
    var lost by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var title by remember { mutableStateOf("") }
    var named by remember { mutableStateOf(false) }
    var text by remember { mutableStateOf("") }
    var marks by remember { mutableStateOf(IntArray(0)) }
    val kept = remember { arrayOf("", "") } // the stored text and Title field as last written or read
    val undo = remember { mutableStateListOf<Draft>() }
    val redo = remember { mutableStateListOf<Draft>() }
    var stamp by remember { mutableLongStateOf(0L) }

    LaunchedEffect(Unit) {
        if (key.isEmpty()) { ready = true; return@LaunchedEffect }
        val e = withContext(Dispatchers.IO) { runCatching { store.alone { store.get(key) } }.getOrNull() } ?: run { lost = true; return@LaunchedEffect }
        val raw = if (e.isNull("body_text")) "" else e.optString("body_text")
        val note = NoteStyleKit.split(raw)
        text = note.text; marks = note.marks; named = note.named; title = NoteStyleKit.titleField(note, e.optString("label"))
        mic.field = TextFieldValue(text, TextRange(text.length))
        kept[0] = raw; kept[1] = title
        ready = true
    }

    // Writes what is on screen, if it differs from what is stored; an empty new note is not made.
    fun save(after: (() -> Unit)? = null) {
        val words = text; val head = title; val styles = marks; val renamed = named
        writer.launch {
            val raw = NoteStyleKit.join(words, styles, head, renamed)
            val untouched = head == kept[1] && NoteStyleKit.split(kept[0]).let { it.text == words && it.marks.contentEquals(styles) }
            val ok = if (!ready || untouched || (key.isEmpty() && words.isBlank() && head.isBlank())) true else runCatching {
                val label = NoteStyleKit.name(head, words)
                if (key.isEmpty()) {
                    val made = UUID.randomUUID().toString()
                    val now = System.currentTimeMillis()
                    store.put(made, JSONObject().put("id", made).put("type", "note").put("_category", "notes").put("label", label).put("body_text", raw)
                        .put("is_private", 0).put("replied", 1).put("created_at", now).put("updated_at", now))
                    key = made
                } else store.change(key) { it.put("label", label).put("body_text", raw) }
                kept[0] = raw; kept[1] = head
            }.isSuccess
            withContext(Dispatchers.Main) { failed = !ok; after?.invoke() }
        }
    }
    val keep by rememberUpdatedState(::save)
    LaunchedEffect(text, marks, title) { if (ready) { delay(600); keep(null) } }
    DisposableEffect(Unit) {
        val owner = context as? ComponentActivity
        val watch = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_STOP) keep(null) }
        owner?.lifecycle?.addObserver(watch)
        onDispose { owner?.lifecycle?.removeObserver(watch); keep(changed) }
    }
    LeaveGuard(failed, "Leave without saving?", "This note could not be saved. What you typed will be lost.")

    // Typing within a moment is one step back.
    fun stepBack(always: Boolean) {
        val now = System.currentTimeMillis()
        if (always || now - stamp > 700) { undo.add(Draft(text, marks, mic.field.selection.end)); if (undo.size > 100) undo.removeAt(0) }
        stamp = if (always) 0L else now
        redo.clear()
    }
    fun take(value: String, cursor: Int) {
        if (value == text) return
        stepBack(false)
        marks = NoteStyleKit.edited(text, marks, value, cursor)
        text = value
    }
    fun step(from: MutableList<Draft>, to: MutableList<Draft>) {
        val d = from.removeLastOrNull() ?: return
        to.add(Draft(text, marks, mic.field.selection.end))
        text = d.text; marks = d.marks; stamp = 0L
        mic.field = TextFieldValue(d.text, TextRange(d.at.coerceIn(0, d.text.length)))
    }
    mic.write = { take(it, mic.field.selection.end) }

    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val colours = if (dark) listOf(Color(0xFFFF3D68), Color(0xFF39FF8E), Color(0xFF2FD0FF)) else listOf(Color(0xFFF0083A), Color(0xFF00B04F), Color(0xFF0A6CFF))
    val styled = VisualTransformation { shown ->
        val out = AnnotatedString.Builder(shown.text)
        val n = minOf(shown.length, marks.size)
        var from = 0
        for (i in 1..n) if (i == n || marks[i] != marks[from]) {
            val m = marks[from]
            if (m != 0) out.addStyle(SpanStyle(
                color = if (NoteStyleKit.colour(m) > 0) colours[NoteStyleKit.colour(m) - 1] else Color.Unspecified,
                fontWeight = if (m and NoteStyleKit.BOLD != 0) FontWeight.Bold else null,
                fontStyle = if (m and NoteStyleKit.ITALIC != 0) FontStyle.Italic else null,
                textDecoration = if (m and NoteStyleKit.UNDERLINE != 0) TextDecoration.Underline else null,
            ), from, i)
            from = i
        }
        TransformedText(out.toAnnotatedString(), OffsetMapping.Identity)
    }

    SoundStep(mic.choosing, { mic.choosing = false }, { LanguageList(mic) }) {
        Column(Modifier.fillMaxSize()) {
            Title(NoteStyleKit.name(title, text).takeIf { title.isNotBlank() || text.isNotBlank() } ?: "New note", back)
            if (lost) Text("This note could not be opened.", color = MaterialTheme.colorScheme.error)
            else if (ready) {
                if (failed) Text("It could not be saved.", color = MaterialTheme.colorScheme.error)
                OutlinedTextField(title, { title = it }, Modifier.fillMaxWidth(), label = { Text("Title") }, singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
                val sel = mic.field.selection
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    fun apply(bit: Int, colour: Int) { stepBack(true); marks = NoteStyleKit.toggle(marks, sel.min, sel.max, bit, colour) }
                    listOf("B" to NoteStyleKit.BOLD, "I" to NoteStyleKit.ITALIC, "U" to NoteStyleKit.UNDERLINE).forEach { (name, bit) ->
                        FilterChip(NoteStyleKit.covered(marks, sel.min, sel.max, bit), { apply(bit, 0) }, { Text(name, fontWeight = FontWeight.Bold) }, enabled = !sel.collapsed)
                    }
                    colours.forEachIndexed { i, colour ->
                        FilterChip(NoteStyleKit.covered(marks, sel.min, sel.max, 0, i + 1), { apply(0, i + 1) }, { Text("●", color = colour) }, enabled = !sel.collapsed)
                    }
                    TextButton({ step(undo, redo) }, enabled = undo.isNotEmpty()) { Text("Undo") }
                    TextButton({ step(redo, undo) }, enabled = redo.isNotEmpty()) { Text("Redo") }
                }
                OutlinedTextField(mic.field, { mic.field = it; take(it.text, it.selection.end) }, Modifier.fillMaxWidth().weight(1f), label = { Text("Note") },
                    visualTransformation = styled, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
                Row(Modifier.padding(vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MicButton(mic)
                    if (key.isNotEmpty()) {
                        var sure by remember { mutableStateOf(false) }
                        OutlinedButton({
                            if (!sure) sure = true else save { scope.launch { if (withContext(Dispatchers.IO) { runCatching { store.bin(key) }.isSuccess }) deleted() else failed = true } }
                        }) { Text(if (sure) "Tap again to delete" else "Delete") }
                    }
                }
                DictationPanel(mic)
            }
        }
    }
}
