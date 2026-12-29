@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import androidx.compose.foundation.BorderStroke
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.ui.draw.clip
import com.arkly.next.store.SortKit
import com.arkly.next.store.SharedCopy
import java.io.File
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.text.KeyboardOptions
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.material.icons.automirrored.rounded.ViewList
import androidx.compose.material.icons.rounded.GridView
import com.arkly.next.store.NoteStyleKit
import com.arkly.next.store.SearchKit
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.ui.graphics.vector.ImageVector
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.ui.platform.LocalContext
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.GeoKit
import com.arkly.next.store.RepeatKit
import com.arkly.next.store.ReminderTabKit
import com.arkly.next.store.Store
import com.arkly.next.store.loadItems
import com.arkly.next.store.saveNote
import com.arkly.next.store.bin
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.activity.SystemBarStyle
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.Place
import androidx.compose.material3.*
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Animatable
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.alpha
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

val Kinds = listOf("Notes", "Voice", "Money", "Reminders", "Locations")

data class Item(val id: Int, val kind: String, val title: String, val detail: String, val key: String = "", val geo: Pair<Double, Double>? = null, val due: Long = 0L, val label: String = "", val rem: ReminderTabKit.Rem? = null, val peek: NoteStyleKit.Note? = null, val words: String = "", val saved: Long = 0L) // key: the stored id; due: when it needs attention (0 for none)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // A widget button opens the app on one capture page; a recreated activity (rotation) does not repeat it.
        if (savedInstanceState == null) capture = Capture.from(intent)
        DefaultCurrency.load(this)
        Look.load(this)
        setContent {
            val dark = Look.dark()
            // The system bars' icons and the window behind the pages follow the app's own look, not only the phone's.
            DisposableEffect(dark) {
                enableEdgeToEdge(
                    statusBarStyle = SystemBarStyle.auto(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT) { dark },
                    navigationBarStyle = SystemBarStyle.auto(android.graphics.Color.argb(0xE6, 0xFF, 0xFF, 0xFF), android.graphics.Color.argb(0x80, 0x1B, 0x1B, 0x1B)) { dark },
                )
                window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(if (dark) 0xFF0B0F0D.toInt() else 0xFFF6F2E8.toInt()))
                onDispose {}
            }
            ArklyTheme(dark) { App(capture) }
        }
    }

    private var capture by mutableStateOf<Capture?>(null)

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        capture = Capture.from(intent)
    }

    // Opening the app (also by tapping the notification) ends an alarm that is still playing.
    override fun onResume() {
        super.onResume()
        ReminderSound.stop(this)
        SharedCopy.dropOld(File(cacheDir, "statement"), System.currentTimeMillis()) // the shared Statement does not stay (Decision 890)
        SharedCopy.dropOld(File(cacheDir, "share"), System.currentTimeMillis())
    }
}

/** A widget button's request: "note", "voice", "money", "reminder" or "location". A new object each time, so the same button twice acts twice. */
class Capture private constructor(val kind: String) {
    companion object { fun from(intent: Intent?): Capture? = intent?.getStringExtra(ArklyWidget.CAPTURE)?.let { Capture(it) } }
}

@Composable
internal fun ArklyTheme(dark: Boolean = Look.dark(), content: @Composable () -> Unit) {
    val colors = if (dark)
        darkColorScheme(primary = Color(0xFFD9B871), onPrimary = Color(0xFF241C06), secondaryContainer = Color(0xFF20392F), onSecondaryContainer = Color(0xFFEFE8D8), background = Color(0xFF0B0F0D), onBackground = Color(0xFFEFE8D8), surface = Color(0xFF0B0F0D), onSurface = Color(0xFFEFE8D8), surfaceVariant = Color(0xFF151C19), onSurfaceVariant = Color(0xFFA8A18F), surfaceContainerHighest = Color(0xFF151C19), inverseSurface = Color(0xFF123529), inverseOnSurface = Color(0xFFF4EEDD), outlineVariant = Color(0xFF3A423D))
    else
        lightColorScheme(primary = Color(0xFF0F4C3A), onPrimary = Color(0xFFFFFFFF), secondaryContainer = Color(0xFFE8E0CB), onSecondaryContainer = Color(0xFF1F1B12), background = Color(0xFFF6F2E8), onBackground = Color(0xFF1F1B12), surface = Color(0xFFF6F2E8), onSurface = Color(0xFF1F1B12), surfaceVariant = Color(0xFFFFFDF8), onSurfaceVariant = Color(0xFF6B6353), surfaceContainerHighest = Color(0xFFFFFDF8), inverseSurface = Color(0xFF12382C), inverseOnSurface = Color(0xFFF4EEDD), outlineVariant = Color(0xFFD6CCB5))
    MaterialTheme(colorScheme = colors, content = content)
}

// Page: "" is Home, "Notes" a list, "Notes/12" an entry.
@Composable
private fun App(capture: Capture?) {
    var page by rememberSaveable { mutableStateOf("") }
    val depth = { p: String -> if (p.isEmpty()) 0 else p.count { it == '/' } + 1 }
    val density = LocalDensity.current
    val context = LocalContext.current
    val store = remember { Store(context) }
    var version by remember { mutableIntStateOf(0) }
    val all = remember { mutableStateListOf<Item>() }
    val playback = rememberPlayback(store)
    // Playing lasts from a list to a recording's page and back; leaving those pages ends it (Decision 934).
    val section = page.substringBefore('/')
    LaunchedEffect(section) { playback.leave() }
    LaunchedEffect(page == "Voice/new") { if (page == "Voice/new") playback.pause() } // not into a new recording
    var failed by remember { mutableStateOf(false) }
    var remTab by rememberSaveable { mutableStateOf("Upcoming") } // the Reminder tab; leaving the list for Home resets it
    LaunchedEffect(page.isEmpty()) { if (page.isEmpty()) remTab = "Upcoming" }
    // Snooze and Done are answered outside this screen, so the entries are read again once one is saved.
    val reread = { if (all.none { it.key.isEmpty() }) version++ } // not over an unsaved one
    val answered = Reminders.changes
    var seen by remember { mutableIntStateOf(answered) }
    LaunchedEffect(answered) { if (answered != seen) { seen = answered; reread() } }
    LaunchedEffect(section == "Reminders") { if (section == "Reminders") reread() }
    // Time passes while away, so Home and the Reminder list are also read again on return.
    val showing by rememberUpdatedState(section)
    DisposableEffect(context) {
        val owner = context as? ComponentActivity
        var away = false
        val watch = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) away = true
            if (event == Lifecycle.Event.ON_RESUME && away && (showing.isEmpty() || showing == "Reminders")) reread()
        }
        owner?.lifecycle?.addObserver(watch)
        onDispose { owner?.lifecycle?.removeObserver(watch) }
    }
    var finishing by remember { mutableStateOf(false) }
    var stuck by remember { mutableStateOf(false) }
    val progress = remember { Progress() }
    val scope = rememberCoroutineScope()
    var draft by rememberSaveable { mutableStateOf("") } // reminder text waiting for its time
    var correctFor by rememberSaveable { mutableStateOf("") } // the account whose balance is being corrected
    var editFor by rememberSaveable { mutableStateOf("") } // the Upcoming entry opened from Money settings
    var widgetTask by rememberSaveable { mutableStateOf(false) } // a capture started from the widget: finishing it closes the app again
    fun keep(kind: String, text: String, detail: String, due: Long = 0L, save: () -> String): Job {
        return scope.launch {
            val id = withContext(Dispatchers.IO) { runCatching(save).getOrNull() }
            val ok = id != null
            all.add(Item(all.size, kind, text.lineSequence().first(), if (ok) detail else "NOT SAVED. Copy this text.\n$text", id.orEmpty(), due = if (ok) due else 0L, peek = if (kind == "Notes") NoteStyleKit.preview(text) else null, words = text, saved = System.currentTimeMillis()))
        }
    }
    // Leaving the reminder page without a time keeps the text as a note, as the current app does.
    var quick by rememberSaveable { mutableStateOf("") } // the Quick note or reminder being typed
    fun keepTyped(): Job? {
        if (quick.isBlank()) return null
        val text = quick
        quick = ""
        return keep("Notes", text, text) { saveNote(store, text) }
    }
    var direct by rememberSaveable { mutableStateOf("") } // an entry opened from Today or Recent: Back returns home (Decision 916)
    var order by rememberSaveable { mutableStateOf(arrayListOf<String>()) } // the Voice list as shown when a recording was opened from it
    var shownKey by rememberSaveable { mutableStateOf("") } // the recording on screen among them
    val recording = { p: String -> p.startsWith("Voice/") && p.substringAfter('/').toIntOrNull() != null }
    val up: () -> Unit = {
        val kept = if (page == "Quick note" || page == "Quick reminder") keepTyped() else null
        if (page == "Reminder" && draft.isNotEmpty()) {
            val text = draft
            draft = ""
            keep("Notes", text, text) { saveNote(store, text) }
        }
        if (widgetTask) {
            widgetTask = false
            val close = { (context as? Activity)?.finish() }
            if (kept == null) close() else scope.launch { kept.join(); close() } // after the save
        }
        else page = if (page != direct && '/' in page) page.substringBeforeLast('/') else ""
    }
    fun setReminder(text: String, at: Long, repeat: String?, sound: SoundSetting?) {
        val saving = keep("Reminders", text, listOf(DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(at)), if (repeat == null) "" else RepeatKit.label(repeat)).filter { it.isNotEmpty() }.joinToString("\n"), at) {
            Reminders.save(context.applicationContext, store, text, at, repeat, sound)
        }
        scope.launch { saving.join(); if (all.lastOrNull()?.key?.isNotEmpty() == true) version++; up() } // after the save: from the widget this closes the app
    }
    LaunchedEffect(capture) {
        val c = capture ?: return@LaunchedEffect
        val target = when (c.kind) { "note" -> "Quick note"; "voice" -> "Voice/new"; "money" -> "Money/new"; "reminder" -> "Quick reminder"; "location" -> "Locations/new"; else -> null }
        keepTyped()
        widgetTask = target != null
        page = target ?: ""
    }
    LaunchedEffect(Unit) { withContext(Dispatchers.IO) { VoiceFiles.purge(context.applicationContext); runCatching { Takes.recover(context.applicationContext, store) }; runCatching { Reminders.restore(context.applicationContext, store) }; runCatching { DueAlerts.sync(context.applicationContext, store) } } }
    LaunchedEffect(version, DefaultCurrency.symbol, Takes.stored) {
        val saved = withContext(Dispatchers.IO) { runCatching { loadItems(store, DefaultCurrency.symbol) } }
        failed = saved.isFailure
        all.clear()
        all.addAll(saved.getOrNull().orEmpty())
        if (saved.isSuccess && playback.key.isNotEmpty() && all.none { it.key == playback.key }) playback.stop() // deleted
        // Entries of both levels open, so they are shown first and an interrupted change is finished after.
        finishing = store.unfinished
        if (finishing) {
            progress.start()
            withContext(Dispatchers.IO) { runCatching { store.finishChange(progress::report) } }
            finishing = false
        }
        stuck = store.unfinished
    }
    // Back asks before it loses anything (Decision 901); a save leaves through `up`, which does not ask.
    val guards = remember { HashMap<String, MutableList<() -> Unsaved>>() } // by page, so a page still leaving does not ask
    var asking by remember { mutableStateOf<Unsaved?>(null) }
    val back: () -> Unit = {
        if (asking != null) asking = null
        else { val lose = guards[page]?.map { it() }?.firstOrNull { it.dirty }; if (lose != null) asking = lose else up() }
    }
    LaunchedEffect(page) { asking = null; if ('/' !in page) direct = "" } // left the entry: its list opens it as usual
    BackHandler(page.isNotEmpty(), back)
    Surface(Modifier.fillMaxSize()) {
        LeaveStep(asking, { asking = null }, { val lose = asking; asking = null; lose?.discard?.invoke(); up() }) {
        AnimatedContent(page, Modifier.windowInsetsPadding(WindowInsets.safeDrawing.exclude(WindowInsets.ime)), transitionSpec = { pageMotion(depth(targetState) > depth(initialState), density) }, label = "page",
            contentKey = { if (recording(it)) "Voice/#" else it }) { p -> // a swipe between recordings stays one page
            CompositionLocalProvider(LocalLeave provides guards.getOrPut(p) { mutableListOf() }) {
            // The keyboard pads each page, not the host: a host that resizes with it moved the arriving page while the keyboard closed.
            val swiping = recording(p) && p != direct && shownKey in order // its pages reach the screen's edges
            val turning = p.startsWith("Notes/") && p != "Notes/new" && p != direct && shownKey in order // a note that swipes
            val side = if (swiping || turning) 0.dp else 16.dp
            Column(Modifier.fillMaxSize().imePadding().padding(horizontal = side)) {
                Column(Modifier.padding(horizontal = 16.dp - side)) {
                    if (failed) Text("The saved entries could not be opened.", color = MaterialTheme.colorScheme.error)
                    if (finishing) { Text("Finishing encryption change…"); ProgressLine(progress) }
                    if (stuck) Text("The encryption change is not finished. Free some space, then reopen the app.", color = MaterialTheme.colorScheme.error)
                }
                if (swiping) VoiceSwipe(store, playback, all, order, shownKey, back,
                    moved = { if (page == p) { shownKey = it.key; page = "Voice/${it.id}" } },
                    edit = { shownKey = it.key; page = "Voice/${it.id}/edit" },
                    deleted = { up(); version++ })
                else if (turning) NoteSwipe(store, order, shownKey, back, { version++ }) { up() }
                else when (depth(p)) {
                    0 -> Home(all, { if ('/' in it) direct = it; page = it }) { kind, text ->
                        when (kind) {
                            "Notes" -> keep(kind, text, text) { saveNote(store, text) }
                            "Reminders" -> { draft = text; page = "Reminder" }
                            else -> all.add(Item(all.size, kind, text, "Added in the trial, not stored"))
                        }
                    }
                    1 -> when (p) {
                        "Safe" -> { Title(p, back); Text("Your private space, with its own password. It comes in stage 3.") }
                        "Settings" -> { Title(p, back); Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                            SettingsCard { LookSettings() }; SettingsCard { UpdateSection() }; SettingsCard { ShelfLevel(store) }; SettingsCard { SoundSettings(store) }
                            // A button that does not fit beside the other takes the next line (Decision 957).
                            FlowRow(Modifier.padding(bottom = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                OutlinedButton({ page = "Settings/Bin" }) { Text("Recently deleted") }
                                OutlinedButton({ page = "Settings/Check" }) { Text("Check a backup") }
                            }
                        } }
                        "Quick note", "Quick reminder" -> {
                            Title(p, back)
                            val mic = rememberMic()
                            SoundStep(mic.choosing, { mic.choosing = false }, { LanguageList(mic) }) {
                            Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            val text = quick
                            var error by remember { mutableStateOf(false) }
                            if (p == "Quick note") NoteField(mic, text, { if (page == p) quick = it }, "Note", 4) // a phrase that lands after the page is left is not kept
                            else OutlinedTextField(text, { quick = it }, Modifier.fillMaxWidth(), label = { Text("Reminder") }, minLines = 4, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
                            if (error) Text("It could not be saved. Copy this text.", color = MaterialTheme.colorScheme.error)
                            Button({
                                if (p == "Quick note") scope.launch {
                                    val ok = withContext(Dispatchers.IO) { runCatching { saveNote(store, text) }.isSuccess }
                                    if (ok) { quick = ""; version++; up() } else error = true
                                } else { draft = text; quick = ""; page = "Reminder" }
                            }, enabled = text.isNotBlank() && !mic.listening) { Text(if (p == "Quick note") "Save" else "Next") }
                            if (p == "Quick note") { MicButton(mic); DictationPanel(mic) }
                            }
                            }
                        }
                        "Reminder" -> {
                            var text by remember { mutableStateOf(draft) } // still shown while the page leaves
                            Title("Reminder", back)
                            ReminderPage(store, text, { text = it; if (page == p) draft = it }) { at, repeat, sound ->
                                if (draft.isNotEmpty()) {
                                    draft = ""
                                    setReminder(text.trim(), at, repeat, sound)
                                }
                            }
                        }
                        else -> Listing(store, { version++ }, playback, all, remTab, { remTab = it }, p, up, { page = "$p/new" }.takeIf { p != "Search" },
                            if (p == "Money") listOf("Statement" to { page = "Money/statement" }, "Balance" to { page = "Money/balance" }, "Add an account" to { page = "Money/account" }, "Settings" to { page = "Money/settings" })
                            else if (p == "Locations") listOf("Map providers" to { page = "Locations/providers" }) else emptyList()) { item, listed ->
                                if (p == "Voice" || p == "Notes") { order = ArrayList(listed.map { it.key }.filter { it.isNotEmpty() }); shownKey = item.key }
                                page = "$p/${item.id}"
                            }
                    }
                    else -> if (p == "Settings/Bin") { Title("Recently deleted", back); BinPage(store) { version++ } }
                        else if (p == "Money/new") { Title("Add money", back); MoneyPage(store, { version++; up() }) }
                        else if (p == "Money/statement") { Title("Statement", back); StatementPage(store, version) }
                        else if (p.startsWith("Money/") && p.endsWith("/correct/edit")) { Title("Edit account", back); EditAccountPage(store, correctFor) { correctFor = it; version++; up() } }
                        else if (p == "Money/balance") { Title("Balance", back); BalancePage(store, version, { page = "Money/balance/review" }) { name -> correctFor = name; page = "Money/balance/correct" } }
                        else if (p == "Money/balance/review") { Title("No account", back); ReviewPage(store, version) { version++ } }
                        else if (p == "Money/balance/correct") { Title("Correct a balance", back); CorrectPage(store, correctFor, { version++ }, { page = "Money/balance/correct/match" }, { page = "Money/balance/correct/edit" }) { version++; up() } }
                        else if (p == "Money/balance/correct/match") { Title("Match statement", back); MatchPage(store, correctFor) { version++; up() } }
                        else if (p == "Money/settings") { Title("Money settings", back); MoneySettingsPage(store, version) { page = "Money/settings/$it" } }
                        else if (p == "Money/settings/remembered") { Title("Remembered choices", back); RememberedPage(store) }
                        else if (p == "Money/settings/currency") { Title("Default currency", back); CurrencyChoicePage() }
                        else if (p == "Money/settings/closed") { Title("Closed accounts", back); ClosedPage(store, version) { version++ } }
                        else if (p == "Money/settings/upcoming") { Title("Upcoming", back); UpcomingPage(store, version) { id -> editFor = id; page = "Money/settings/upcoming/open" } }
                        else if (p == "Money/settings/upcoming/open") { Title("Edit", back); EditPage(store, editFor) { version++; up() } }
                        else if (p.startsWith("Money/settings/") && p.endsWith("/add")) { Title("Add an account", back); AccountPage(store) { version++; up() } }
                        else if (p.startsWith("Money/settings/") && p.endsWith("/correct/match")) { Title("Match statement", back); MatchPage(store, correctFor) { version++; up() } }
                        else if (p.startsWith("Money/settings/") && p.endsWith("/correct")) { Title("Correct a balance", back); CorrectPage(store, correctFor, { version++ }, { page = "$p/match" }, { page = "$p/edit" }) { version++; up() } }
                        else if (p.startsWith("Money/settings/")) { val type = p.substringAfterLast('/'); Title(BalanceKit.typeLabel(type), back); AccountKindPage(store, version, type, { page = "$p/add" }) { name -> correctFor = name; page = "$p/correct" } }
                        else if (p == "Money/account") { Title("Add an account", back); AccountPage(store) { version++; up() } }
                        // A note opens as its editor. One that could not be saved has no id and keeps the plain page.
                        else if (p.startsWith("Notes/") && (p == "Notes/new" || p.substringAfter('/').toIntOrNull()?.let { all.getOrNull(it)?.key?.isEmpty() } != true)) {
                            var noteKey by rememberSaveable(p) { mutableStateOf<String?>(null) }
                            if (noteKey == null) noteKey = if (p == "Notes/new") "" else all.getOrNull(p.substringAfter('/').toInt())?.key
                            noteKey?.let { NotePage(store, it.ifEmpty { null }, back, { version++ }) { up() } }
                        }
                        else if (p == "Voice/new") { Title("Voice note", back); VoicePage(store) { version++; up() } }
                        else if (p == "Locations/providers") { Title("Map providers", back); MapProvidersPage(store) { up() } }
                        else if (p == "Reminders/new") {
                            var text by rememberSaveable { mutableStateOf("") }
                            var set by remember { mutableStateOf(false) } // one reminder, however often it is tapped
                            FormGuard(text)
                            Title("Add a reminder", back)
                            ReminderPage(store, text, { text = it }, note = false) { at, repeat, sound ->
                                if (!set) { set = true; setReminder(text.trim(), at, repeat, sound) }
                            }
                        }
                        else if (p == "Locations/new") { Title("Add location", back); LocationPage(store) { version++; up() } }
                        else if (p.endsWith("/edit")) { Title("Edit", back); val key = all.getOrNull(p.split('/')[1].toInt())?.key; if (key != null) EditPage(store, key) { version++; up() } }
                        else if (p == "Settings/Check") { Title("Check a backup", back); CheckBackup(store) { version++ } } else all.getOrNull(p.substringAfter('/').toInt()).let { item ->
                            Title(item?.title ?: "Gone", back)
                            if (item != null && (item.key.isNotEmpty() || item.geo != null)) EntryActions(store, item, { page = "$p/edit" }) { up(); version++ }
                            if (item != null && item.kind == "Voice" && item.key.isNotEmpty()) StoredVoice(playback, item.key)
                            if (item != null && item.kind == "Money" && item.key.isNotEmpty()) UpcomingBar(store, item.key) { version++; up() } // the list is read again, so go back to it
                            val geo = item?.geo
                            // A location scrolls as a whole: the map is as tall as it is wide.
                            if (geo == null || item == null) Text(item?.detail ?: "Trial entries are not stored.", Modifier.verticalScroll(rememberScrollState()))
                            else Column(Modifier.verticalScroll(rememberScrollState())) {
                                val (lat, lng) = geo
                                if (item.key.isNotEmpty()) LocationMap(store, item.key, lat, lng)
                                Text(item.detail)
                            }
                        }
                }
            }
            }
        }
        }
    }
}

@Composable
private fun SettingsCard(content: @Composable () -> Unit) {
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) { Box(Modifier.padding(16.dp)) { content() } }
}

/** The actions of an entry's page in one row, an icon with its word (Decision 967); Delete takes a second tap. */
@Composable
internal fun EntryActions(store: Store, item: Item, edit: () -> Unit, deleted: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        if (item.key.isNotEmpty()) {
            ActionTile(Icons.Rounded.Edit, "Edit", edit)
            ActionTile(Icons.Rounded.Share, "Share", { scope.launch { shareEntry(context, store, item.key) } })
        }
        item.geo?.let { (lat, lng) ->
            val at = GeoKit.decimal(lat, lng)
            // The phone's maps app; nothing is requested from the network here.
            ActionTile(Icons.Rounded.Map, "Maps", {
                try { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:${at.replace(" ", "")}?q=${at.replace(" ", "")}"))) } catch (e: ActivityNotFoundException) { }
            })
            ActionTile(Icons.Rounded.ContentCopy, "Copy", { (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("", at)) })
        }
        if (item.key.isNotEmpty()) {
            var sure by remember(item.key) { mutableStateOf(false) }
            ActionTile(Icons.Rounded.Delete, if (sure) "Sure?" else "Delete", {
                if (!sure) sure = true else scope.launch {
                    if (withContext(Dispatchers.IO) { runCatching { store.bin(item.key) }.isSuccess.also { if (it) runCatching { DueAlerts.sync(context.applicationContext, store) } } }) deleted()
                }
            }, warn = sure)
        }
    }
}

@Composable
private fun RowScope.ActionTile(picture: ImageVector, word: String, act: () -> Unit, warn: Boolean = false) {
    val colors = MaterialTheme.colorScheme
    Surface(act, Modifier.weight(1f), shape = RoundedCornerShape(16.dp), color = if (warn) colors.errorContainer else colors.secondaryContainer,
        contentColor = if (warn) colors.onErrorContainer else colors.onSecondaryContainer) {
        Column(Modifier.padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(picture, null, Modifier.size(22.dp))
            FixedText { Text(word, Modifier.padding(top = 4.dp), style = MaterialTheme.typography.labelSmall, maxLines = 1, softWrap = false) }
        }
    }
}

@Composable
internal fun Title(text: String, back: (() -> Unit)? = null, actions: (@Composable RowScope.() -> Unit)? = null) {
    Row((if (actions == null) Modifier else Modifier.fillMaxWidth()).padding(vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        if (back != null) Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Back", Modifier.clickable(onClick = back).padding(end = 16.dp).size(32.dp))
        // Beside buttons the name takes what width is left, on one line.
        Text(text, if (actions == null) Modifier else Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall, fontFamily = FontFamily.Serif, fontWeight = FontWeight.Bold,
            maxLines = if (actions == null) Int.MAX_VALUE else 1, overflow = TextOverflow.Ellipsis)
        actions?.invoke(this)
    }
}

fun tint(kind: String) = Color(when (kind) { "Notes" -> 0xFF4A7BAE; "Voice" -> 0xFFB25069; "Money" -> 0xFF33896A; "Reminders" -> 0xFFB98A34; "Locations" -> 0xFF39868C; else -> 0xFF7A7F87 })

fun icon(kind: String) = when (kind) { "Notes" -> Icons.Rounded.Description; "Voice" -> Icons.Rounded.Mic; "Money" -> Icons.Rounded.Payments; "Reminders" -> Icons.Rounded.Notifications; "Locations" -> Icons.Rounded.Place; else -> Icons.Rounded.AttachFile }

/** The soft separator above the entries of one day, week or month (Decisions 350, 366). */
@Composable
fun DateHeading(label: String) {
    // A grid's full-row cell asks for its whole width; the pill keeps its own.
    Surface(Modifier.wrapContentWidth(Alignment.Start).padding(top = 6.dp, bottom = 8.dp), shape = RoundedCornerShape(50), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurfaceVariant) {
        Text(label, Modifier.padding(horizontal = 11.dp, vertical = 3.dp), style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
fun Entry(item: Item, play: Playback? = null, faded: Boolean = false, open: () -> Unit) {
    val selection = LocalSelection.current
    val picking = selection?.on == true
    val picked = picking && item.key in selection!!.keys
    val round = RoundedCornerShape(20.dp)
    Surface(Modifier.alpha(if (faded) 0.6f else 1f).fillMaxWidth().padding(bottom = 8.dp).clip(round).pickable(selection, item.key, open), shape = round,
        color = if (picked) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface,
        border = if (picked) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null) {
        // A recording's box fills as far as it was played, while the voice pages are open (Decisions 933, 934).
        val voice = play?.takeIf { item.kind == "Voice" && item.key.isNotEmpty() }
        val lit = voice != null && item.key in voice.lit
        val reveal = remember(item.key) { Animatable(if (voice != null && item.key in voice.swept) 1f else 0f) }
        LaunchedEffect(item.key) { voice?.know(item.key) }
        LaunchedEffect(lit) {
            if (lit) {
                voice?.swept?.add(item.key)
                reveal.animateTo(1f, tween(600, easing = FastOutSlowInEasing)) // sweeps in to where it was left
            } else reveal.snapTo(0f)
        }
        val wash = tint(item.kind).copy(alpha = 0.16f)
        // Read while drawing, so only the fill is redrawn each frame; the card's shape clips it.
        val fill = if (voice != null && lit) Modifier.drawBehind {
            val length = voice.length(item.key)
            val part = if (length > 0) voice.place(item.key) / length else 0f
            drawRect(wash, size = size.copy(width = size.width * part.coerceIn(0f, 1f) * reveal.value))
        } else Modifier
        Row(Modifier.fillMaxWidth().then(fill).heightIn(min = 72.dp).padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            // A recording's tile is its play button (Decision 931).
            if (picked) Icon(Icons.Rounded.CheckCircle, "Selected", tint = MaterialTheme.colorScheme.primary)
            else if (play != null && !picking && item.kind == "Voice" && item.key.isNotEmpty()) {
                val on = (play.playing || play.rewinding) && play.key == item.key
                FilledTonalIconButton({ play.toggle(item.key) }, colors = IconButtonDefaults.filledTonalIconButtonColors(tint(item.kind).copy(alpha = 0.16f), tint(item.kind))) {
                    Icon(if (on) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, if (on) "Pause" else "Play")
                }
            } else Icon(icon(item.kind), null, tint = tint(item.kind))
            Column(Modifier.padding(start = 16.dp)) {
                Text(item.title, style = MaterialTheme.typography.titleMedium, maxLines = if (tightScreen()) 3 else 1, overflow = TextOverflow.Ellipsis)
                // A recording always shows its time; the place too once its box is filled.
                val under = if (voice == null) item.detail else {
                    val line by remember(voice, item.key, item.detail) {
                        derivedStateOf {
                            val length = voice.length(item.key)
                            val time = if (length == 0) "" else if (item.key in voice.lit) VoiceFiles.clock(voice.place(item.key).toInt()) + " / " + VoiceFiles.clock(length) else VoiceFiles.clock(length)
                            listOf(time, item.detail).filter { it.isNotBlank() }.joinToString("  ·  ")
                        }
                    }
                    line
                }
                if (under.isNotBlank()) Text(under, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = if (tightScreen()) 3 else 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
private fun Listing(store: Store, changed: () -> Unit, play: Playback, all: List<Item>, tab: String, pick: (String) -> Unit, kind: String, back: () -> Unit, add: (() -> Unit)? = null, more: List<Pair<String, () -> Unit>> = emptyList(), open: (Item, List<Item>) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    val notes = LocalContext.current.getSharedPreferences("note", Context.MODE_PRIVATE)
    var tiles by remember { mutableStateOf(notes.getBoolean("grid", false)) } // the Notes list as a grid (Decision 415)
    var sort by rememberSaveable { mutableStateOf("new") } // Search only, as the current app (Decision 970)
    val selection = remember(kind) { Selection() }
    BackHandler(selection.on) { selection.clear() }
    var type by rememberSaveable { mutableStateOf("All") } // Search's filters (Decision 971)
    var period by rememberSaveable { mutableStateOf("any") }
    var renaming by remember(kind) { mutableStateOf<List<Item>?>(null) }
    var renamed by remember(kind) { mutableStateOf(emptyList<Item>()) } // still drawn while the form leaves
    renaming?.let { renamed = it }
    val found = remember(kind, query, all.toList()) { all.filter { (kind == "Search" || it.kind == kind) && SearchKit.matches("${it.title} ${it.words}", query) } }
    // A type the words no longer find counts as All (src/js/browse.js).
    val of = if (kind == "Search" && found.any { it.kind == type }) type else "All"
    val shown = remember(found, sort, of, period) {
        val since = if (kind == "Search") SortKit.since(period, System.currentTimeMillis()) else null
        SortKit.sorted(found.filter { (of == "All" || it.kind == of) && (since == null || it.saved >= since) }.reversed(), sort, { it.title }, { it.saved })
    } // last saved first; an item's id is its place in the loaded list, so the list itself stays as loaded
    // The button shows the layout a tap turns to.
    if (kind != "Reminders") SideEffect { selection.visible = shown.mapNotNull { it.key.ifEmpty { null } } }
    val density = LocalDensity.current
    val listState = rememberLazyListState()
    OverStep(renaming != null, { if (renamed.isNotEmpty()) RenameForm(store, renamed, { renaming = null }) { renaming = null; selection.clear(); changed() } }) {
    AnimatedContent(selection.on, transitionSpec = { pageMotion(targetState, density) }, label = "title") { picking ->
        if (picking) SelectionHeader(selection, store, changed) { keys ->
            val byKey = all.associateBy { it.key }
            renaming = keys.mapNotNull { byKey[it] }.ifEmpty { null }
        }
        else Title(kind, back, if (kind != "Notes") null else { {
            IconButton({ tiles = !tiles; notes.edit().putBoolean("grid", tiles).apply() }) {
                Icon(if (tiles) Icons.AutoMirrored.Rounded.ViewList else Icons.Rounded.GridView, if (tiles) "Show as a list" else "Show as a grid")
            }
        } })
    }
    if (add != null || more.isNotEmpty()) FlowRow(Modifier.padding(bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        add?.let { FilledTonalButton(it) { Text(when (kind) { "Notes" -> "New note"; "Locations" -> "Add a location"; "Voice" -> "Record a voice note"; "Reminders" -> "Add a reminder"; else -> "Add a money entry" }) } }
        more.forEach { (name, go) -> OutlinedButton(go) { Text(name) } }
    }
    if (kind == "Voice") {
        val context = LocalContext.current
        var earpiece by remember { mutableStateOf(VoiceSettings.earpiece(context)) }
        FlowRow(Modifier.padding(bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Play on", Modifier.align(Alignment.CenterVertically), style = MaterialTheme.typography.labelMedium)
            OutputChips(earpiece) { earpiece = it; VoiceSettings.setEarpiece(context, it); play.output(it) }
        }
    }
    OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth().padding(bottom = 12.dp), placeholder = { Text("Search") }, singleLine = true, shape = RoundedCornerShape(16.dp))
    if (kind == "Search") FlowRow(Modifier.padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        val types = listOf("All" to "All types (${found.size})") + Kinds.mapNotNull { k -> found.count { it.kind == k }.takeIf { it > 0 }?.let { k to "$k ($it)" } }
        DropChip(of, types) { type = it }
        DropChip(period, SortKit.PERIODS) { period = it }
        DropChip(sort, SortKit.MODES) { sort = it }
    }
    if (kind == "Reminders") {
        // A change of tab drops what was picked: it is no longer in sight.
        CompositionLocalProvider(LocalSelection provides selection) { ReminderTabs(shown, tab, { selection.clear(); pick(it) }) { open(it, shown) } }
        return@OverStep
    }
    val none = if (query.isNotBlank() || found.isNotEmpty() && kind == "Search") "No match." else if (kind == "Search") "Nothing to search yet." else "Nothing here yet."
    // A new entry is added above the one first shown; a keyed list keeps that one in view, so jump back to the newest while at the top (Decision 862).
    LaunchedEffect(shown.firstOrNull()?.id) { if (listState.firstVisibleItemIndex <= 2) listState.scrollToItem(0) }
    val dated = sort == "new" || sort == "old" // headings only while the order is by date (Decision 350)
    CompositionLocalProvider(LocalSelection provides selection) {
    AnimatedContent(kind == "Notes" && tiles, Modifier.fillMaxSize(), transitionSpec = { pageMotion(targetState, density) }, label = "layout") { grid ->
        if (grid) NoteGrid(shown, none) { open(it, shown) }
        else LazyColumn(Modifier.fillMaxSize(), state = listState) {
            val now = System.currentTimeMillis()
            if (shown.isEmpty()) item { Text(none, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            var last = ""
            shown.forEach {
                val heading = if (dated) ReminderTabKit.heading(it.saved, now, false) else ""
                if (heading.isNotEmpty() && heading != last) item(key = "on $heading ${it.id}") { DateHeading(heading) }
                last = heading
                item(key = it.id) { Entry(it, play) { open(it, shown) } }
            }
        }
    }
    }
    }
}
