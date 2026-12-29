@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.DriveFileRenameOutline
import androidx.compose.material.icons.rounded.SaveAlt
import androidx.compose.material.icons.rounded.SelectAll
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.arkly.next.store.SortKit
import com.arkly.next.store.Store
import com.arkly.next.store.bin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The entries picked in one list, by their keys (Decision 970). [visible] is what the list shows now; only those are acted on. */
class Selection {
    var keys by mutableStateOf(emptySet<String>())
    var visible by mutableStateOf(emptyList<String>()) // in the order shown
    val on get() = keys.isNotEmpty()
    fun toggle(key: String) { if (key.isNotEmpty()) keys = if (key in keys) keys - key else keys + key }
    fun clear() { keys = emptySet() }
}

val LocalSelection = compositionLocalOf<Selection?> { null }

/** A tap opens, a long press picks; while picking, a tap picks or drops. */
fun Modifier.pickable(selection: Selection?, key: String, open: () -> Unit) = combinedClickable(
    onLongClick = selection?.let { { it.toggle(key) } },
    onClick = { if (selection?.on == true) selection.toggle(key) else open() },
)

/** Close and how many, then Select all, Rename, Share, Save to phone and Delete, in the title's place. */
@Composable
fun SelectionHeader(selection: Selection, store: Store, changed: () -> Unit, rename: (List<String>) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val chosen = selection.visible.filter { it in selection.keys }
    var sure by remember(chosen) { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    fun say(text: String) = Toast.makeText(context, text, Toast.LENGTH_LONG).show()
    fun save(folder: android.net.Uri?) {
        busy = true
        scope.launch {
            val failed = saveEntries(context, store, chosen, folder)
            val done = chosen.size - failed
            say((if (done == 1) "1 entry saved" else "$done entries saved") + (if (folder == null) " in Download/Arkly" else "") + if (failed > 0) ", $failed failed" else "")
            busy = false
            selection.clear()
        }
    }
    // Before Android 10 the person picks the folder.
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { if (it != null) save(it) }
    val ready = chosen.isNotEmpty() && !busy
    // Where one line is too narrow, the actions take the next one.
    FlowRow(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
      Row(verticalAlignment = Alignment.CenterVertically) {
        IconButton({ selection.clear() }) { Icon(Icons.Rounded.Close, "Stop selecting") }
        Text("${chosen.size}", Modifier.padding(horizontal = 8.dp), style = MaterialTheme.typography.titleLarge, maxLines = 1)
      }
      Row {
        IconButton({ selection.keys = selection.visible.toSet() }) { Icon(Icons.Rounded.SelectAll, "Select all") }
        IconButton({ rename(chosen) }, enabled = ready) { Icon(Icons.Rounded.DriveFileRenameOutline, "Rename") }
        IconButton({ scope.launch { shareEntries(context, store, chosen) } }, enabled = ready) { Icon(Icons.Rounded.Share, "Share") }
        IconButton({ if (Build.VERSION.SDK_INT >= 29) save(null) else pick.launch(null) }, enabled = ready) { Icon(Icons.Rounded.SaveAlt, "Save to phone") }
        IconButton({
            if (!sure) sure = true else {
                busy = true
                scope.launch {
                    val failed = withContext(Dispatchers.IO) {
                        chosen.count { runCatching { store.bin(it) }.isFailure }.also { runCatching { DueAlerts.sync(context.applicationContext, store) } }
                    }
                    if (failed > 0) say("$failed could not be deleted.")
                    busy = false
                    selection.clear()
                    changed()
                }
            }
        }, enabled = ready, colors = if (sure) IconButtonDefaults.iconButtonColors(containerColor = MaterialTheme.colorScheme.errorContainer, contentColor = MaterialTheme.colorScheme.onErrorContainer) else IconButtonDefaults.iconButtonColors()) {
            Icon(Icons.Rounded.Delete, if (sure) "Tap again to delete" else "Delete")
        }
      }
    }
}

@Composable
fun SortChips(mode: String, pick: (String) -> Unit) {
    FlowRow(Modifier.padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        SortKit.MODES.forEach { (key, name) -> FilterChip(key == mode, { pick(key) }, { Text(name) }) }
    }
}

/** One of Search's choices: a chip showing what is set, which lists the others. */
@Composable
fun DropChip(chosen: String, options: List<Pair<String, String>>, pick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        FilterChip(false, { open = true }, { Text(options.firstOrNull { it.first == chosen }?.second ?: "") }, trailingIcon = { Icon(Icons.Rounded.ArrowDropDown, null) })
        DropdownMenu(open, { open = false }) {
            options.forEach { (key, name) ->
                DropdownMenuItem({ Text(name) }, { open = false; pick(key) }, trailingIcon = if (key == chosen) { { Icon(Icons.Rounded.Check, "Chosen") } } else null)
            }
        }
    }
}
