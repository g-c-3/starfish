package com.arkly.next

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.TextLayoutResult
import android.content.Context
import androidx.activity.ComponentActivity
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.FormatListBulleted
import androidx.compose.material.icons.automirrored.rounded.Redo
import androidx.compose.material.icons.automirrored.rounded.Undo
import androidx.compose.material.icons.rounded.Search
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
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
import com.arkly.next.store.ListKit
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
@OptIn(ExperimentalFoundationApi::class)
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
    var finding by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    var replacement by rememberSaveable { mutableStateOf("") }
    var matchCase by rememberSaveable { mutableStateOf(false) }
    var current by remember { mutableIntStateOf(-1) } // the match last gone to
    val prefs = remember { context.getSharedPreferences("note", Context.MODE_PRIVATE) }
    var size by remember { mutableFloatStateOf(prefs.getInt("size", 16).toFloat()) }
    var listing by rememberSaveable { mutableStateOf(false) } // the List choice, a step of this page
    var indent by remember { mutableStateOf(prefs.getString("list_indent", "none") ?: "none") }
    val scroll = rememberScrollState() // held here, so the note keeps its place across that step
    val field = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current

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
    val found = if (finding) NoteStyleKit.find(text, query, matchCase) else emptyList()
    // To the next or previous match from the cursor, around the ends. The keyboard goes, so nothing is typed over it by mistake.
    fun go(step: Int) {
        if (found.isEmpty()) return
        val sel = mic.field.selection
        current = if (step > 0) found.indexOfFirst { it >= sel.max }.coerceAtLeast(0) else found.indexOfLast { it < sel.min }.let { if (it < 0) found.lastIndex else it }
        mic.field = TextFieldValue(text, TextRange(found[current], found[current] + query.length))
        field.requestFocus()
        // The field taking focus asks for the keyboard, so it is put away after that, not before.
        scope.launch { delay(120); keyboard?.hide() }
    }
    fun replace(places: List<Int>) {
        if (places.isEmpty()) return
        stepBack(true)
        val (words, styles) = NoteStyleKit.replace(text, marks, places, query.length, replacement)
        text = words; marks = styles; current = -1
        mic.field = TextFieldValue(words, TextRange((places.first() + replacement.length).coerceAtMost(words.length)))
    }

    // A list change to the lines of the selection, one step for Undo; nothing when no line changes.
    fun list(change: (Int, Int) -> ListKit.Result?) {
        val sel = mic.field.selection
        val r = change(sel.start, sel.end) ?: return
        stepBack(true)
        text = r.text; marks = r.marks; current = -1
        mic.field = TextFieldValue(r.text, TextRange(r.start, r.end))
    }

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
        found.forEachIndexed { n, at ->
            if (at + query.length <= shown.length) out.addStyle(SpanStyle(background = Color(0xFFD7B56D).copy(alpha = if (n == current) 0.6f else 0.3f)), at, at + query.length)
        }
        TransformedText(out.toAnnotatedString(), OffsetMapping.Identity)
    }

    SoundStep(listing, { listing = false }, {
        ListChoice(indent, { picked ->
            indent = picked
            prefs.edit().putString("list_indent", picked).apply()
            list { a, b -> ListKit.reindent(text, marks, a, b, picked) } // the step stays: a style is picked next
        }) { kind -> list { a, b -> ListKit.apply(text, marks, a, b, kind, indent) }; listing = false }
    }) {
    SoundStep(mic.choosing, { mic.choosing = false }, { LanguageList(mic) }) {
        Column(Modifier.fillMaxSize()) {
            Title(NoteStyleKit.name(title, text).takeIf { title.isNotBlank() || text.isNotBlank() } ?: "New note", back)
            if (lost) Text("This note could not be opened.", color = MaterialTheme.colorScheme.error)
            else if (ready) {
                if (failed) Text("It could not be saved.", color = MaterialTheme.colorScheme.error)
                OutlinedTextField(title, { title = it }, Modifier.fillMaxWidth(), label = { Text("Title") }, singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
                val sel = mic.field.selection
                val density = LocalDensity.current
                val motion = pageMotion(true, density)
                AnimatedVisibility(finding, enter = motion.targetContentEnter, exit = pageMotion(false, density).initialContentExit) {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(query, { query = it; current = -1 }, Modifier.weight(1f), label = { Text("Find") }, singleLine = true)
                            TextButton({ go(-1) }, enabled = found.isNotEmpty()) { Text("Previous") }
                            TextButton({ go(1) }, enabled = found.isNotEmpty()) { Text("Next") }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(replacement, { replacement = it }, Modifier.weight(1f), label = { Text("Replace with") }, singleLine = true)
                            // One at a time: the first press goes to a match, the next replaces it.
                            TextButton({ val at = found.getOrNull(current); if (at != null && mic.field.selection.min == at) replace(listOf(at)) else go(1) }, enabled = found.isNotEmpty()) { Text("Replace") }
                            TextButton({ replace(found) }, enabled = found.isNotEmpty()) { Text("All") }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            FilterChip(matchCase, { matchCase = !matchCase; current = -1 }, { Text("Match case") })
                            if (query.isNotEmpty()) Text(if (found.isEmpty()) "Not found" else if (current in found.indices) "${current + 1} of ${found.size}" else "${found.size} found")
                        }
                    }
                }
                // Two fingers on the text change its size, 10 to 42, kept for every note (Decisions 416, 417).
                val pinch = Modifier.pointerInput(Unit) {
                    awaitEachGesture {
                        var from = 0f
                        var was = size
                        do {
                            val event = awaitPointerEvent(PointerEventPass.Initial)
                            val down = event.changes.filter { it.pressed }
                            if (down.size == 2) {
                                val apart = (down[0].position - down[1].position).getDistance()
                                if (from == 0f) { if (apart > 10f) { from = apart; was = size } }
                                else size = (was * apart / from).roundToInt().coerceIn(10, 42).toFloat()
                                event.changes.forEach { it.consume() }
                            } else from = 0f
                        } while (event.changes.any { it.pressed })
                        prefs.edit().putInt("size", size.roundToInt()).apply()
                    }
                }
                // The note scrolls in a box of ours, so it can be moved when the keyboard takes room from it (Decision 949).
                val into = remember { BringIntoViewRequester() }
                var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
                var room by remember { mutableIntStateOf(0) }
                var focused by remember { mutableStateOf(false) }
                val colors = MaterialTheme.colorScheme
                LaunchedEffect(room, focused) {
                    if (!focused) return@LaunchedEffect
                    delay(80) // each step of the keyboard's rise starts this again; the last one moves
                    val l = layout ?: return@LaunchedEffect
                    val at = l.getCursorRect(mic.field.selection.min.coerceIn(0, l.layoutInput.text.length))
                    into.bringIntoView(at.copy(bottom = at.bottom + with(density) { 28.dp.toPx() })) // the handle too
                }
                BoxWithConstraints(
                    Modifier.fillMaxWidth().weight(1f).then(pinch).onSizeChanged { room = it.height }
                        .drawBehind {
                            val line = (if (focused) 2.dp else 1.dp).toPx()
                            drawRoundRect(if (focused) colors.primary else colors.outline, Offset(line / 2, line / 2), Size(this.size.width - line, this.size.height - line), CornerRadius(4.dp.toPx()), Stroke(line))
                        }.padding(2.dp),
                ) {
                    val tall = maxHeight
                    Box(Modifier.fillMaxSize().verticalScroll(scroll)) {
                        BasicTextField(mic.field, { mic.field = it; take(it.text, it.selection.end) },
                            Modifier.fillMaxWidth().heightIn(min = tall).padding(14.dp).bringIntoViewRequester(into).focusRequester(field).onFocusChanged { focused = it.isFocused },
                            textStyle = LocalTextStyle.current.copy(color = colors.onSurface, fontSize = size.sp, lineHeight = (size * 1.45f).sp),
                            cursorBrush = SolidColor(colors.primary), visualTransformation = styled,
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences), onTextLayout = { layout = it })
                        if (text.isEmpty()) Text("Note", Modifier.padding(14.dp), color = colors.onSurfaceVariant, fontSize = size.sp)
                    }
                }
                // Under the note, so the Copy and Paste menu over a selection cannot cover them (Decision 947).
                // Every tool stays on screen: the width is shared, not scrolled (Decision 915).
                FixedText {
                    // The gap is for the selection handles, which hang about 25 dp under the last line (Decision 948).
                    Row(Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        fun apply(bit: Int, colour: Int) { stepBack(true); marks = NoteStyleKit.toggle(marks, sel.min, sel.max, bit, colour) }
                        listOf("B" to NoteStyleKit.BOLD, "I" to NoteStyleKit.ITALIC, "U" to NoteStyleKit.UNDERLINE).forEach { (name, bit) ->
                            ToolKey(name, !sel.collapsed, NoteStyleKit.covered(marks, sel.min, sel.max, bit), { apply(bit, 0) }) { Text(name, fontWeight = FontWeight.Bold) }
                        }
                        colours.forEachIndexed { i, colour ->
                            ToolKey(listOf("Red", "Green", "Blue")[i], !sel.collapsed, NoteStyleKit.covered(marks, sel.min, sel.max, 0, i + 1), { apply(0, i + 1) }) { Text("●", color = colour) }
                        }
                        ToolKey("List", true, false, { keyboard?.hide(); listing = true }) { Icon(Icons.AutoMirrored.Rounded.FormatListBulleted, null, Modifier.size(20.dp)) }
                        ToolKey("Find and replace", true, finding, { finding = !finding; current = -1 }) { Icon(Icons.Rounded.Search, null, Modifier.size(20.dp)) }
                        ToolKey("Undo", undo.isNotEmpty(), false, { step(undo, redo) }) { Icon(Icons.AutoMirrored.Rounded.Undo, null, Modifier.size(20.dp)) }
                        ToolKey("Redo", redo.isNotEmpty(), false, { step(redo, undo) }) { Icon(Icons.AutoMirrored.Rounded.Redo, null, Modifier.size(20.dp)) }
                    }
                }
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
}

private val BULLETS = listOf("dot" to "Dots", "circle" to "Circles", "square" to "Squares", "arrow" to "Arrows", "dash" to "Dashes", "check" to "Checks")
private val NUMBERED = listOf("num" to "Numbers", "romanS" to "Roman small", "romanB" to "Roman big", "alphaS" to "Letters small", "alphaB" to "Letters big")

/** The list styles and the indentation, two to a row (Decisions 414 and 421). */
@Composable
private fun ListChoice(indent: String, setIndent: (String) -> Unit, pick: (String) -> Unit) {
    @Composable
    fun rows(items: List<Pair<String, String>>, face: (String) -> String, on: (String) -> Boolean, click: (String) -> Unit) =
        items.chunked(2).forEach { pair ->
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                pair.forEach { (kind, name) ->
                    val tile = Modifier.weight(1f).fillMaxHeight()
                    if (on(kind)) FilledTonalButton({ click(kind) }, tile) { Text(face(kind) + name) }
                    else OutlinedButton({ click(kind) }, tile) { Text(face(kind) + name) }
                }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    Text("Bullets", style = MaterialTheme.typography.titleMedium)
    rows(BULLETS, { ListKit.marker(it, 1) + "  " }, { false }, pick)
    Text("Numbered", style = MaterialTheme.typography.titleMedium)
    rows(NUMBERED, { ListKit.marker(it, 1) + "  " }, { false }, pick)
    Text("Indentation", style = MaterialTheme.typography.titleMedium)
    rows(listOf("origin" to "Origin", "full" to "Full", "none" to "None"), { "" }, { it == indent }, setIndent)
    OutlinedButton({ pick("none") }, Modifier.fillMaxWidth()) { Text("No list") }
}

/** One tool of the note's row; [name] is read out. */
@Composable
private fun RowScope.ToolKey(name: String, enabled: Boolean, on: Boolean, click: () -> Unit, face: @Composable () -> Unit) {
    val colors = MaterialTheme.colorScheme
    // The outline and fill are drawn here each time, over one unchanging modifier chain: an outline set as a modifier was lost when a key woke.
    Box(
        Modifier.weight(1f).height(40.dp)
            .drawBehind {
                val corner = CornerRadius(10.dp.toPx())
                if (on) drawRoundRect(colors.secondaryContainer, cornerRadius = corner)
                val line = 1.dp.toPx()
                drawRoundRect(colors.outlineVariant, Offset(line / 2, line / 2), Size(this.size.width - line, this.size.height - line), corner, Stroke(line))
            }
            .clip(RoundedCornerShape(10.dp)).clickable(enabled = enabled, role = Role.Button, onClick = click)
            .semantics { contentDescription = name },
        contentAlignment = Alignment.Center,
    ) { Box(Modifier.graphicsLayer { alpha = if (enabled) 1f else 0.4f }) { face() } }
}

