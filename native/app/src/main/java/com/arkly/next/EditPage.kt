package com.arkly.next

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.arkly.next.store.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun EditPage(store: Store, id: String, done: () -> Unit) {
    val scope = rememberCoroutineScope()
    var label by remember { mutableStateOf("") }
    var body by remember { mutableStateOf<String?>(null) } // null: the text is not editable
    var styled by remember { mutableStateOf(false) }
    var ready by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(id) {
        val e = withContext(Dispatchers.IO) { runCatching { store.alone { store.get(id) } }.getOrNull() } ?: run { failed = true; return@LaunchedEffect }
        label = e.optString("label")
        val text = if (e.isNull("body_text")) "" else e.optString("body_text")
        styled = text.contains(STYLE_MARK)
        if (e.optString("type") == "note" && !styled) body = text
        ready = true
    }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(label, { label = it }, Modifier.fillMaxWidth(), label = { Text("Title") })
        body?.let { OutlinedTextField(it, { new -> body = new }, Modifier.fillMaxWidth(), label = { Text("Note") }, minLines = 6) }
        if (styled) Text("This note has formatting, which editing here would misplace. Only the title can change.")
        if (failed) Text("It could not be saved.", color = MaterialTheme.colorScheme.error)
        Button({
            scope.launch {
                val ok = withContext(Dispatchers.IO) {
                    runCatching { store.change(id) { e -> e.put("label", label.trim()); body?.let { e.put("body_text", it) } } }.isSuccess
                }
                if (ok) done() else failed = true
            }
        }, enabled = ready && label.isNotBlank()) { Text("Save") }
    }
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
                TextButton({ act { store.unbin(id); Reminders.restore(context, store) } }) { Text("Restore") }
                TextButton({ if (sure == id) act { store.forever(id) } else sure = id }) { Text(if (sure == id) "Sure?" else "Erase") }
            }
        }
    }
}
