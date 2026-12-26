package com.arkly.next

import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.arkly.next.store.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.DateFormat
import java.util.Calendar
import java.util.Date

@Composable
fun EditPage(store: Store, id: String, done: () -> Unit) {
    val scope = rememberCoroutineScope()
    var label by remember { mutableStateOf("") }
    var body by remember { mutableStateOf<String?>(null) } // null: the text is not editable
    var styled by remember { mutableStateOf(false) }
    var ready by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    val context = LocalContext.current.applicationContext
    var reminder by remember { mutableStateOf<JSONObject?>(null) } // a reminder made here: its time and repeat change
    var moneyForm by remember { mutableStateOf(false) } // a money entry the form can change: it has its own page (Decision 854)
    var imported by remember { mutableStateOf(false) } // an imported reminder rings in the current app until the switch
    LaunchedEffect(id) {
        val e = withContext(Dispatchers.IO) { runCatching { store.alone { store.get(id) } }.getOrNull() } ?: run { failed = true; return@LaunchedEffect }
        label = e.optString("label")
        if (e.optString("type") == "money" && !e.isNull("money_json")) moneyForm = runCatching { JSONObject(e.getString("money_json")).optString("kind") }.getOrDefault("").let { k -> MoneyKit.ALL.any { it.first == k } }
        val text = if (e.isNull("body_text")) "" else e.optString("body_text")
        styled = text.contains(STYLE_MARK)
        if (e.optString("type") == "note" && !styled) body = text
        if (e.optString("type") == "reminder") { if (e.optInt("trial_alarm") == 1) reminder = e else imported = true }
        ready = true
    }
    if (moneyForm) { MoneyPage(store, done, id); return }
    var sounds by rememberSaveable { mutableStateOf(false) }
    var own by remember { mutableStateOf(ReminderSound.own(context, id)) }
    val r = reminder
    val w = if (r == null) null else {
        val at = r.optLong("fire_at")
        val cal = Calendar.getInstance().apply { timeInMillis = at }
        rememberWhen(cal.get(Calendar.HOUR_OF_DAY), cal.get(Calendar.MINUTE), daysFromToday(at), if (r.isNull("repeat_rule")) null else r.optString("repeat_rule").ifEmpty { null })
    }
    // Only a moved time or repeat has to be ahead: a title can change on a reminder that has rung.
    val moved = r != null && w != null && (w.at() != r.optLong("fire_at") || w.repeat != (if (r.isNull("repeat_rule")) null else r.optString("repeat_rule").ifEmpty { null }))
    FormGuard(label, body, w?.at(), w?.repeat, ready = ready)
    val mic = rememberMic()
    SoundStep(mic.choosing, { mic.choosing = false }, { LanguageList(mic) }) {
    SoundStep(sounds, { sounds = false }, { OwnSound(store, own) { own = it; ReminderSound.saveOwn(context, id, it) } }) {
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(label, { label = it }, Modifier.fillMaxWidth(), label = { Text("Title") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        body?.let { NoteField(mic, it, { new -> body = new }, "Note", 6); MicButton(mic); DictationPanel(mic) }
        if (styled) Text("This note has formatting, which editing here would misplace. Only the title can change.")
        if (failed) Text("It could not be saved.", color = MaterialTheme.colorScheme.error)
        if (imported) Text("This reminder rings in the current app until the switch. Only its title can change here.")
        if (r != null && w != null) {
            ReminderState(r)
            WhenFields(w, warn = moved, centered = false)
            OutlinedButton({ sounds = true }) { Text(soundLine(own)) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // Snooze only after it rang, or for a series (the notification offers the same).
                if (r.optInt("rang") == 1 || !r.isNull("repeat_rule")) OutlinedButton({
                    scope.launch { if (withContext(Dispatchers.IO) { runCatching { Reminders.snooze(context, store, id) }.isSuccess }) done() else failed = true }
                }) { Text("Snooze 10 min") }
                if (r.isNull("completed_at")) OutlinedButton({
                    scope.launch { if (withContext(Dispatchers.IO) { runCatching { Reminders.done(context, store, id) }.isSuccess }) done() else failed = true }
                }) { Text("Done") }
            }
        }
        Button({
            scope.launch {
                val ok = withContext(Dispatchers.IO) {
                    runCatching {
                        store.change(id) { e -> e.put("label", label.trim()); body?.let { e.put("body_text", it) } }
                        // A changed time or repeat starts the reminder again (src/js/app.js).
                        if (moved && w != null) Reminders.reset(context, store, id, w.at(), w.repeat)
                        Unit
                    }.isSuccess
                }
                if (ok) done() else failed = true
            }
        }, enabled = ready && label.isNotBlank() && !mic.listening && (!moved || w?.valid() == true)) { Text("Save") }
    }
    }
    }
}

/** What a reminder is doing now: done, snoozed, or when it is next due. */
@Composable
private fun ReminderState(r: JSONObject) {
    val fmt = { t: Long -> DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(t)) }
    val snoozed = if (r.isNull("snoozed_until")) 0L else r.optLong("snoozed_until")
    val line = when {
        !r.isNull("completed_at") -> "Done ${fmt(r.optLong("completed_at"))}"
        snoozed > System.currentTimeMillis() -> "Snoozed until ${fmt(snoozed)}"
        else -> null
    }
    if (line != null) Text(line, style = MaterialTheme.typography.bodyMedium)
}

@Composable
fun BinPage(store: Store, changed: () -> Unit) {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    var rows by remember { mutableStateOf(emptyList<Pair<String, String>>()) }
    var sure by remember { mutableStateOf("") }
    var turn by remember { mutableIntStateOf(0) }
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(turn) {
        withContext(Dispatchers.IO) { runCatching { store.binned() } }.onSuccess { rows = it }.onFailure { failed = true }
    }
    fun act(work: () -> Unit) {
        scope.launch {
            failed = withContext(Dispatchers.IO) { runCatching(work).isFailure }
            turn++
            changed()
        }
    }
    Column(Modifier.verticalScroll(rememberScrollState())) {
        Text("Deleted entries are kept for 30 days.")
        if (failed) Text("That did not work.", color = MaterialTheme.colorScheme.error)
        rows.forEach { (id, label) ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(label, Modifier.weight(1f), maxLines = 1)
                TextButton({ act { store.unbin(id); Reminders.restore(context, store); DueAlerts.sync(context, store) } }) { Text("Restore") }
                TextButton({ if (sure == id) act { store.forever(id) } else sure = id }) { Text(if (sure == id) "Sure?" else "Erase") }
            }
        }
    }
}
