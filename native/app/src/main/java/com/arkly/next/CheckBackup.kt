package com.arkly.next

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.arkly.next.backup.BackupError
import com.arkly.next.backup.BackupReader
import com.arkly.next.backup.BackupSink
import com.arkly.next.store.Counted
import com.arkly.next.store.Store
import com.arkly.next.store.importBackup
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.OutputStream
import java.text.DateFormat
import java.util.Date

private val Names = linkedMapOf("notes" to "Notes", "voice" to "Voice", "images" to "Pictures", "pdfs" to "PDFs", "files" to "Files",
    "reminders" to "Reminders", "locations" to "Locations", "money" to "Money", "expenses" to "Expenses", "private_vault" to "Vault")

// Reads the whole backup and counts it. File bytes are measured and dropped; nothing is stored or sent.
private fun summarise(open: () -> java.io.InputStream, passkey: String): String {
    val start = System.currentTimeMillis()
    var unlocked = 0L
    var created = 0L
    var tags = 0
    var files = 0
    var size = 0L
    val counts = HashMap<String, Int>()
    val counter = object : OutputStream() {
        override fun write(b: Int) { size++ }
        override fun write(b: ByteArray, off: Int, len: Int) { size += len }
    }
    val total = BackupReader.read(open, passkey, object : BackupSink {
        override fun head(head: JSONObject) {
            unlocked = System.currentTimeMillis() - start
            created = head.optLong("createdAt")
            tags = head.optJSONArray("tags")?.length() ?: 0
        }
        override fun entry(entry: JSONObject, hasFile: Boolean): OutputStream? {
            if (hasFile) files++
            return if (hasFile) counter else null
        }
        override fun entryDone(entry: JSONObject) { counts.addOne(entry.optString("_category")) }
    })
    return buildString {
        appendLine("The whole backup was read.")
        if (created > 0) appendLine("Made: " + DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(created)))
        appendLine("Entries: $total")
        Names.forEach { (key, name) -> counts[key]?.let { appendLine("  $name: $it") } }
        appendLine("Files inside: $files (%.1f MB)".format(size / 1048576.0))
        appendLine("Tags: $tags")
        append("Unlocked in %.1f s, read in %.1f s".format(unlocked / 1000.0, (System.currentTimeMillis() - start) / 1000.0))
    }
}

private fun HashMap<String, Int>.addOne(key: String) { this[key] = (this[key] ?: 0) + 1 }

@Composable
fun CheckBackup(store: Store, imported: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var file by remember { mutableStateOf<Uri?>(null) }
    var passkey by remember { mutableStateOf("") }
    var hint by remember { mutableStateOf("") }
    var result by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var checked by remember { mutableStateOf(false) }
    val progress = remember { Progress() }
    fun open(uri: Uri): () -> java.io.InputStream = {
        val size = runCatching { context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } }.getOrNull() ?: -1L
        var done = 0L
        Counted(context.contentResolver.openInputStream(uri) ?: throw java.io.IOException()) { done += it; progress.report(done, size) }
    }
    fun start(work: () -> String) {
        busy = true
        progress.start()
        scope.launch {
            result = withContext(Dispatchers.IO) {
                try { work() }
                catch (e: BackupError) {
                    when (e.reason) {
                        BackupError.Reason.NOT_A_BACKUP -> "This file is not an Arkly backup."
                        BackupError.Reason.WRONG_PASSKEY -> "Wrong passkey."
                        BackupError.Reason.DAMAGED -> "The backup is damaged or incomplete."
                    }
                }
                catch (e: OutOfMemoryError) { "This backup is too large for this phone to check." }
                catch (e: Exception) { "It could not be completed. Nothing was added." }
            }
            busy = false
        }
    }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            file = uri; passkey = ""; hint = ""; result = ""; checked = false
            start { hint = BackupReader.hint(open(uri)); "" }
        }
    }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Reads a backup to show what is in it. Nothing is saved or changed.")
        OutlinedButton({ pick.launch(arrayOf("*/*")) }, enabled = !busy) { Text("Choose a backup") }
        file?.let { uri ->
            if (hint.isNotEmpty()) Text("Hint: $hint")
            OutlinedTextField(passkey, { passkey = it; checked = false }, Modifier.fillMaxWidth(), enabled = !busy, singleLine = true,
                label = { Text("Backup passkey") }, visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
            Button({ val key = passkey; result = ""; checked = false; start { summarise(open(uri), key).also { checked = true } } }, enabled = !busy && passkey.isNotEmpty()) { Text("Check") }
        }
        if (busy) ProgressLine(progress)
        if (result.isNotEmpty()) Text(result)
        file?.let { uri ->
            if (checked) Button({ val key = passkey; checked = false; start { importBackup(store, open(uri), key).also { imported() } } }, enabled = !busy) { Text("Add to this trial") }
        }
        Spacer(Modifier.height(16.dp))
    }
}
