package com.arkly.next

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.webkit.MimeTypeMap
import android.widget.Toast
import androidx.core.content.FileProvider
import com.arkly.next.store.ShareKit
import com.arkly.next.store.SharedCopy
import com.arkly.next.store.Store
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.text.DateFormat
import java.util.Date

/** Words go to the phone's share sheet. */
fun shareText(context: Context, text: String, title: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text).putExtra(Intent.EXTRA_SUBJECT, title)
    context.startActivity(Intent.createChooser(send, "Share"))
}

/** One stored entry, as words or as a copy of its file that does not stay (Decision 890). */
suspend fun shareEntry(context: Context, store: Store, key: String) {
    runCatching {
        val entry = withContext(Dispatchers.IO) { requireNotNull(store.get(key)) }
        val title = if (entry.isNull("label")) "" else entry.optString("label")
        val time = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT)
        val day = DateFormat.getDateInstance(DateFormat.MEDIUM)
        val words = ShareKit.text(entry, { day.format(Date(it)) }, { time.format(Date(it)) }, System.currentTimeMillis())
        if (words != null) return shareText(context, words, title)
        val extension = (if (entry.isNull("extension")) "" else entry.optString("extension")).ifEmpty { if (entry.optString("type") == "voice") "m4a" else "bin" }
        val file = withContext(Dispatchers.IO) {
            val dir = File(context.cacheDir, "share").apply { mkdirs() }
            SharedCopy.dropOld(dir, System.currentTimeMillis())
            val name = title.replace(Regex("[\\\\/:*?\"<>|\\n]"), "_").removeSuffix(".$extension").take(60).ifBlank { "arkly" }
            File(dir, "$name.$extension").also { made -> made.outputStream().use { store.readFile(entry.getString("shelf_file"), it) } }
        }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
        val send = Intent(Intent.ACTION_SEND).setType(MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension.lowercase()) ?: "application/octet-stream")
            .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(file.name, uri)
        context.startActivity(Intent.createChooser(send, "Share"))
    }.onFailure { Toast.makeText(context, "It could not be shared.", Toast.LENGTH_LONG).show() }
}
