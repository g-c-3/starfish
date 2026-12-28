package com.arkly.next

import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Share
import android.content.Context
import androidx.activity.ComponentActivity
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.material.icons.automirrored.rounded.KeyboardTab
import androidx.compose.material.icons.rounded.Menu
import androidx.compose.material.icons.rounded.Tag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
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
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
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

// Every note page reads these, the neighbour of a swipe too. Wrap lasts until the app closes; ruled lines are kept (Decisions 288, 417).
private var noteWrap by mutableStateOf(true)
private var noteRuled by mutableStateOf<Boolean?>(null)

/** A note's page: the Title, the text with its styles, saved as it is typed (current app, Decisions 303 to 309; native, 943). */
@Composable
fun NotePage(store: Store, id: String?, back: () -> Unit, changed: () -> Unit, shown: Boolean = true, free: (Boolean) -> Unit = {}, deleted: () -> Unit) {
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
    var panel by rememberSaveable { mutableStateOf("") } // "find", "lines" or "goto": one at a time
    val finding = panel == "find"
    var lineNumber by rememberSaveable { mutableStateOf("") }
    var middle by remember { mutableStateOf(false) } // the last step was Go to line
    var query by rememberSaveable { mutableStateOf("") }
    var replacement by rememberSaveable { mutableStateOf("") }
    var matchCase by rememberSaveable { mutableStateOf(false) }
    var current by remember { mutableIntStateOf(-1) } // the match last gone to
    val prefs = remember { context.getSharedPreferences("note", Context.MODE_PRIVATE) }
    var size by remember { mutableFloatStateOf(prefs.getInt("size", 16).toFloat()) }
    var listing by rememberSaveable { mutableStateOf(false) } // the List choice, a step of this page
    var indent by remember { mutableStateOf(prefs.getString("list_indent", "none") ?: "none") }
    val place = remember { intArrayOf(0, -10000) } // the note's scroll, kept across that step and until it is opened again
    var goTo by remember { mutableIntStateOf(0) }
    var focused by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current

    LaunchedEffect(Unit) {
        if (noteRuled == null) noteRuled = prefs.getBoolean("ruled", false)
        if (key.isEmpty()) { ready = true; return@LaunchedEffect }
        val e = withContext(Dispatchers.IO) { runCatching { store.alone { store.get(key) } }.getOrNull() } ?: run { lost = true; return@LaunchedEffect }
        val raw = if (e.isNull("body_text")) "" else e.optString("body_text")
        val note = NoteStyleKit.split(raw)
        text = note.text; marks = note.marks; named = note.named; title = NoteStyleKit.titleField(note, e.optString("label"))
        mic.field = TextFieldValue(text, TextRange(text.length))
        kept[0] = raw; kept[1] = title
        prefs.getString("at_$key", null)?.split(',')?.mapNotNull(String::toIntOrNull)?.takeIf { it.size == 2 }?.let { place[0] = it[0]; place[1] = it[1] }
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
    // Where the note is scrolled to, for the next time it is opened (Decision 954). A number, none of the note's words.
    fun mark() { if (ready && key.isNotEmpty()) prefs.edit().putString("at_$key", "${place[0]},${place[1]}").apply() }
    val marked by rememberUpdatedState(::mark)
    LaunchedEffect(text, marks, title) { if (ready) { delay(600); keep(null) } }
    DisposableEffect(Unit) {
        val owner = context as? ComponentActivity
        val watch = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_STOP) { keep(null); marked() } }
        owner?.lifecycle?.addObserver(watch)
        onDispose { owner?.lifecycle?.removeObserver(watch); marked(); keep(changed) }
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
        keyboard?.hide()
        focus.clearFocus()
        middle = false
        goTo++
    }
    val lineCount = text.count { it == '\n' } + 1
    fun jump() {
        val n = lineNumber.trim().toIntOrNull() ?: return
        mic.field = TextFieldValue(text, TextRange(ListKit.lineStart(text, n.coerceIn(1, lineCount))))
        keyboard?.hide()
        focus.clearFocus()
        panel = ""
        lineNumber = ""
        middle = true
        goTo++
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

    // Whether a sideways swipe may leave for the next note.
    val typing = WindowInsets.ime.getBottom(LocalDensity.current) > 0
    val still = typing || mic.open || listing || !mic.field.selection.collapsed
    LaunchedEffect(shown, still) { if (shown) free(!still) }
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val colours = notePens(dark)
    SoundStep(listing, { listing = false }, {
        ListChoice(indent, { picked ->
            indent = picked
            prefs.edit().putString("list_indent", picked).apply()
            list { a, b -> ListKit.reindent(text, marks, a, b, picked) } // the step stays: a style is picked next
        }) { kind -> list { a, b -> ListKit.apply(text, marks, a, b, kind, indent) }; listing = false }
    }) {
    SoundStep(mic.choosing, { mic.choosing = false }, { LanguageList(mic) }) {
        Column(Modifier.fillMaxSize()) {
            // Mic, Share and Delete stand beside the note's name (Decisions 953, 965); the text size there is held so both stay whole.
            // Where the header is short of room, the buttons are icons and the name gives way to them: the Title field stands below (Decision 966).
            val screen = LocalConfiguration.current
            val small = screen.screenWidthDp < 340 || screen.fontScale > 1.15f
            Title(if (small && ready) "" else NoteStyleKit.name(title, text).takeIf { title.isNotBlank() || text.isNotBlank() } ?: "New note", back) {
                if (ready) FixedText {
                    Row(Modifier.padding(start = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        MicButton(mic, true)
                        if (key.isNotEmpty()) {
                            // The words on the screen, without their styles.
                            OutlinedIconButton({ shareText(context, text.ifEmpty { title }, title) }) { Icon(Icons.Rounded.Share, "Share") }
                            var sure by remember { mutableStateOf(false) }
                            val press: () -> Unit = { if (!sure) sure = true else save { scope.launch { if (withContext(Dispatchers.IO) { runCatching { store.bin(key) }.isSuccess }) deleted() else failed = true } } }
                            // Icons only in this header (Decision 967); red asks for the second tap.
                            OutlinedIconButton(press, colors = if (sure) IconButtonDefaults.outlinedIconButtonColors(MaterialTheme.colorScheme.errorContainer, MaterialTheme.colorScheme.onErrorContainer) else IconButtonDefaults.outlinedIconButtonColors()) {
                                Icon(Icons.Rounded.Delete, if (sure) "Tap again to delete" else "Delete")
                            }
                        }
                    }
                }
            }
            if (lost) Text("This note could not be opened.", color = MaterialTheme.colorScheme.error)
            else if (ready) {
                if (failed) Text("It could not be saved.", color = MaterialTheme.colorScheme.error)
                OutlinedTextField(title, { title = it }, Modifier.fillMaxWidth(), label = { Text("Title") }, singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
                val sel = mic.field.selection
                val density = LocalDensity.current
                AnimatedContent(panel, transitionSpec = { pageMotion(targetState.isNotEmpty(), density) }, label = "panel") { open ->
                    when (open) {
                        "find" -> Column {
                            FieldLine({ OutlinedTextField(query, { query = it; current = -1 }, it, label = { Text("Find") }, singleLine = true) }) {
                                TextButton({ go(-1) }, enabled = found.isNotEmpty()) { Text("Previous") }
                                TextButton({ go(1) }, enabled = found.isNotEmpty()) { Text("Next") }
                            }
                            FieldLine({ OutlinedTextField(replacement, { replacement = it }, it, label = { Text("Replace with") }, singleLine = true) }) {
                                // One at a time: the first press goes to a match, the next replaces it.
                                TextButton({ val at = found.getOrNull(current); if (at != null && mic.field.selection.min == at) replace(listOf(at)) else go(1) }, enabled = found.isNotEmpty()) { Text("Replace") }
                                TextButton({ replace(found) }, enabled = found.isNotEmpty()) { Text("All") }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                FilterChip(matchCase, { matchCase = !matchCase; current = -1 }, { Text("Match case") })
                                if (query.isNotEmpty()) Text(if (found.isEmpty()) "Not found" else if (current in found.indices) "${current + 1} of ${found.size}" else "${found.size} found")
                            }
                        }
                        "lines" -> {
                            val chips: @Composable () -> Unit = {
                                FilterChip(noteWrap, { noteWrap = !noteWrap }, { Text("Text wrap") })
                                FilterChip(noteRuled == true, { val on = noteRuled != true; noteRuled = on; prefs.edit().putBoolean("ruled", on).apply() }, { Text("Ruled lines") })
                            }
                            if (tightScreen()) Column { chips() } else Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { chips() }
                        }
                        "goto" -> FieldLine({
                            OutlinedTextField(lineNumber, { lineNumber = it.filter(Char::isDigit).take(7) }, it, label = { Text("Line, 1 to $lineCount") }, singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Go), keyboardActions = KeyboardActions(onGo = { jump() }))
                        }) { TextButton({ jump() }, enabled = lineNumber.isNotEmpty()) { Text("Go") } }
                        else -> Spacer(Modifier.fillMaxWidth())
                    }
                }
                Spacer(Modifier.height(6.dp))
                // Two fingers on the text change its size, 10 to 42, kept for every note (Decisions 416, 417).
                val colors = MaterialTheme.colorScheme
                Box(
                    Modifier.fillMaxWidth().weight(1f).drawBehind {
                        val line = (if (focused) 2.dp else 1.dp).toPx()
                        drawRoundRect(if (focused) colors.primary else colors.outline, Offset(line / 2, line / 2), Size(this.size.width - line, this.size.height - line), CornerRadius(4.dp.toPx()), Stroke(line))
                    }.padding(2.dp),
                ) {
                    NoteEdit(
                        mic.field, marks, found, current, query.length, size, goTo, middle, noteWrap, noteRuled == true, place,
                        NoteInk(colors.onSurface.toArgb(), colors.onSurfaceVariant.toArgb(), colors.primary.toArgb(), colours.map { it.toArgb() },
                            colors.onSurface.copy(alpha = if (dark) 0.12f else 0.16f).toArgb(), colors.onSurfaceVariant.copy(alpha = 0.7f).toArgb()),
                        Modifier.fillMaxSize(),
                        changed = { words, at -> mic.field = TextFieldValue(words, at); take(words, at.end) },
                        // While words are changing, the change itself brings the selection.
                        moved = { at -> if (at.max <= mic.field.text.length) mic.field = mic.field.copy(selection = at) },
                        sized = { to, done -> size = to; if (done) prefs.edit().putInt("size", to.roundToInt()).apply() },
                        focused = { focused = it },
                    )
                }
                // Under the note in two rows, styles then the rest, so the Copy and Paste menu over a selection cannot cover them (Decision 947).
                // Every tool stays on screen: the width is shared, not scrolled (Decision 915).
                FixedText { Column {
                    // The gap is for the selection handles, which hang about 25 dp under the last line (Decision 948).
                    Row(Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        fun apply(bit: Int, colour: Int) { stepBack(true); marks = NoteStyleKit.toggle(marks, sel.min, sel.max, bit, colour) }
                        listOf("B" to NoteStyleKit.BOLD, "I" to NoteStyleKit.ITALIC, "U" to NoteStyleKit.UNDERLINE).forEach { (name, bit) ->
                            ToolKey(name, !sel.collapsed, NoteStyleKit.covered(marks, sel.min, sel.max, bit), { apply(bit, 0) }) { Text(name, fontWeight = FontWeight.Bold) }
                        }
                        colours.forEachIndexed { i, colour ->
                            ToolKey(listOf("Red", "Green", "Blue")[i], !sel.collapsed, NoteStyleKit.covered(marks, sel.min, sel.max, 0, i + 1), { apply(0, i + 1) }) { Text("●", color = colour) }
                        }
                    }
                    Row(Modifier.fillMaxWidth().padding(bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        fun show(which: String) { panel = if (panel == which) "" else which; current = -1 }
                        ToolKey("Text wrap and ruled lines", true, panel == "lines", { show("lines") }) { Icon(Icons.Rounded.Menu, null, Modifier.size(20.dp)) }
                        ToolKey("Tab", true, false, { list { a, b -> ListKit.tab(text, marks, a, b) } }) { Icon(Icons.AutoMirrored.Rounded.KeyboardTab, null, Modifier.size(20.dp)) }
                        ToolKey("Go to line", true, panel == "goto", { show("goto") }) { Icon(Icons.Rounded.Tag, null, Modifier.size(20.dp)) }
                        ToolKey("List", true, false, { keyboard?.hide(); listing = true }) { Icon(Icons.AutoMirrored.Rounded.FormatListBulleted, null, Modifier.size(20.dp)) }
                        ToolKey("Find and replace", true, finding, { show("find") }) { Icon(Icons.Rounded.Search, null, Modifier.size(20.dp)) }
                        ToolKey("Undo", undo.isNotEmpty(), false, { step(undo, redo) }) { Icon(Icons.AutoMirrored.Rounded.Undo, null, Modifier.size(20.dp)) }
                        ToolKey("Redo", redo.isNotEmpty(), false, { step(redo, undo) }) { Icon(Icons.AutoMirrored.Rounded.Redo, null, Modifier.size(20.dp)) }
                    }
                } }
                DictationPanel(mic)
            }
        }
    }
    }
}

/** The three colours of a note's words (Decision 415). */
fun notePens(dark: Boolean) = if (dark) listOf(Color(0xFFFF3D68), Color(0xFF39FF8E), Color(0xFF2FD0FF)) else listOf(Color(0xFFF0083A), Color(0xFF00B04F), Color(0xFF0A6CFF))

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

