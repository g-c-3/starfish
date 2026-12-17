package com.arkly.next

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.arkly.next.store.Store
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val Levels = listOf("Off" to "Not encrypted", "Good" to "AES-256", "Super" to "XChaCha20", "Supreme" to "Both, one over the other")

@Composable
fun ShelfLevel(store: Store) {
    val scope = rememberCoroutineScope()
    var level by remember { mutableIntStateOf(store.level) }
    var askOff by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    val progress = remember { Progress() }
    fun change(to: Int) {
        progress.start()
        askOff = false
        busy = true
        message = ""
        scope.launch {
            message = withContext(Dispatchers.IO) {
                val start = System.currentTimeMillis()
                runCatching { store.changeLevel(to, progress::report) }.fold(
                    { "Changed in %.1f s".format((System.currentTimeMillis() - start) / 1000.0) },
                    { "Not finished. Entries stay readable; it continues at the next start." },
                )
            }
            level = store.level
            busy = false
        }
    }
    Column {
        Text("Shelf encryption", style = MaterialTheme.typography.titleMedium)
        Levels.forEachIndexed { i, (name, note) ->
            Row(Modifier.fillMaxWidth().selectable(level == i, enabled = !busy) { if (i == level && !store.unfinished) askOff = false else if (i == 0) askOff = true else change(i) }.padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically) {
                RadioButton(level == i, null, enabled = !busy)
                Text("$name · $note", Modifier.padding(start = 12.dp))
            }
        }
        if (askOff) OutlinedButton({ change(0) }) { Text("Store entries and files unencrypted") }
        if (busy) ProgressLine(progress)
        if (message.isNotEmpty()) Text(message)
        if (!busy && store.unfinished) Text("This change is not finished. Tap the selected level to retry.")
    }
}
