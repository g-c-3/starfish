package com.arkly.next

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.arkly.next.store.MoneyKit
import com.arkly.next.store.Store
import com.arkly.next.store.change
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.DateFormat
import java.util.Calendar
import java.util.Date
import java.util.UUID

/** Mark a To pay or To receive entry done, or open it again (Decision 842). A repeating one stays open for its next day and the time marked is kept as a one-off done entry. */
private fun reschedule(store: Store, key: String, day: Long): Unit = store.alone {
    val d = JSONObject(requireNotNull(store.get(key)).getString("money_json"))
    val moved = requireNotNull(MoneyKit.reschedule(d, day)) // null: done, not Upcoming, or an end day before it
    store.change(key) { it.put("money_json", moved.toString()) }
}

private fun markDone(store: Store, key: String, done: Boolean): Unit = store.alone {
    val e = store.get(key) ?: error("the entry is gone")
    val d = JSONObject(e.getString("money_json"))
    val now = System.currentTimeMillis()
    if (!done) {
        val open = requireNotNull(MoneyKit.setDone(d, false, now))
        store.change(key) { it.put("money_json", open.toString()) }
        return@alone
    }
    val r = requireNotNull(MoneyKit.markPaid(d, now))
    if (r.inPlace) store.change(key) { it.put("money_json", r.paid.toString()) }
    else {
        // The done copy is written first: an interruption leaves a spare done entry, never a lost one.
        val id = UUID.randomUUID().toString()
        store.put(id, JSONObject(e.toString()).put("id", id).put("money_json", r.paid.toString()).put("created_at", now).put("updated_at", now))
        store.change(key) { it.put("money_json", requireNotNull(r.next).toString()) }
    }
}

@Composable
fun UpcomingBar(store: Store, key: String, changed: () -> Unit) {
    val scope = rememberCoroutineScope()
    val app = LocalContext.current.applicationContext
    var details by remember { mutableStateOf<JSONObject?>(null) }
    var failed by remember { mutableStateOf(false) }
    var moving by remember { mutableStateOf(false) }
    LaunchedEffect(key) {
        details = withContext(Dispatchers.IO) { runCatching { JSONObject(requireNotNull(store.alone { store.get(key) }).getString("money_json")) }.getOrNull() }
    }
    val d = details
    val status = d?.let { MoneyKit.status(it, System.currentTimeMillis()) }
    if (d != null && status != null) {
        val day = { t: Long -> DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(t)) }
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(when (status) { "done" -> "Done ${day(d.optLong("doneAt"))}"; "overdue" -> "Overdue, was due ${day(d.optLong("due"))}"; else -> "Due ${day(d.optLong("due"))}" })
            MoneyKit.REPEATS.firstOrNull { it.first == d.optString("repeat") }?.let { Text("Repeats ${it.second.lowercase()}", style = MaterialTheme.typography.bodySmall) }
            if (d.optLong("until") != 0L) Text("Ends ${day(d.optLong("until"))}", style = MaterialTheme.typography.bodySmall)
            if (d.opt("notify") == false) Text("Notification off", style = MaterialTheme.typography.bodySmall)
            Button({
                scope.launch {
                    val ok = withContext(Dispatchers.IO) { runCatching { markDone(store, key, status != "done") }.isSuccess.also { if (it) runCatching { DueAlerts.sync(app, store) } } }
                    if (ok) changed() else failed = true
                }
            }) { Text(if (status == "done") "Reopen" else if (d.optString("kind") == "toreceive") "Mark received" else "Mark paid") }
            if (status != "done") OutlinedButton({ moving = true }) { Text("Reschedule") }
            if (failed) Text("It could not be saved.", color = MaterialTheme.colorScheme.error)
        }
        if (moving) DayPickerDialog(daysFromToday(d.optLong("due")), -3650, { off ->
            scope.launch {
                val moved = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, off) }.timeInMillis
                val ok = withContext(Dispatchers.IO) { runCatching { reschedule(store, key, moved) }.isSuccess.also { if (it) runCatching { DueAlerts.sync(app, store) } } }
                if (ok) changed() else failed = true
            }
        }, { moving = false })
    }
}
