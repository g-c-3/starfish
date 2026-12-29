package com.arkly.next

import android.content.ContentValues
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.MediaStore
import java.io.OutputStream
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

/** An entry as it leaves the app: [words], or the copy of a stored file. */
private class Leaving(val title: String, val name: String, val extension: String, val words: String?, val file: String?) {
    val type get() = if (words != null) "text/plain" else MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension.lowercase()) ?: "application/octet-stream"
    fun write(store: Store, out: OutputStream) = if (words != null) out.write(words.toByteArray()) else store.readFile(requireNotNull(file), out)
}

private fun leaving(store: Store, key: String): Leaving {
    val entry = requireNotNull(store.get(key))
    val title = if (entry.isNull("label")) "" else entry.optString("label")
    val time = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT)
    val day = DateFormat.getDateInstance(DateFormat.MEDIUM)
    val words = ShareKit.text(entry, { day.format(Date(it)) }, { time.format(Date(it)) }, System.currentTimeMillis())
    val extension = if (words != null) "txt" else (if (entry.isNull("extension")) "" else entry.optString("extension")).ifEmpty { if (entry.optString("type") == "voice") "m4a" else "bin" }
    val name = title.replace(Regex("[\\\\/:*?\"<>|\\n]"), "_").removeSuffix(".$extension").take(60).ifBlank { "arkly" }
    return Leaving(title, name, extension, words, if (words != null) null else entry.getString("shelf_file"))
}

/** Words go as text; files, and words beside them, as copies that do not stay (Decision 890). */
suspend fun shareEntries(context: Context, store: Store, keys: List<String>) {
    runCatching {
        val all = withContext(Dispatchers.IO) { keys.map { leaving(store, it) } }
        if (all.isEmpty()) return
        if (all.all { it.words != null }) return shareText(context, all.joinToString("\n\n") { it.words!! }, all.singleOrNull()?.title ?: "Arkly")
        val files = withContext(Dispatchers.IO) {
            val dir = File(context.cacheDir, "share").apply { mkdirs() }
            SharedCopy.dropOld(dir, System.currentTimeMillis())
            val used = mutableSetOf<String>()
            all.map { one ->
                var name = "${one.name}.${one.extension}"
                var n = 1
                while (!used.add(name)) name = "${one.name} (${++n}).${one.extension}"
                File(dir, name).also { made -> made.outputStream().use { one.write(store, it) } }
            }
        }
        val uris = ArrayList(files.map { FileProvider.getUriForFile(context, "${context.packageName}.files", it) })
        val send = if (uris.size == 1) Intent(Intent.ACTION_SEND).setType(all[0].type).putExtra(Intent.EXTRA_STREAM, uris[0])
        else Intent(Intent.ACTION_SEND_MULTIPLE).setType("*/*").putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(files[0].name, uris[0]).apply { uris.drop(1).forEach { addItem(ClipData.Item(it)) } }
        context.startActivity(Intent.createChooser(send, "Share"))
    }.onFailure { Toast.makeText(context, "It could not be shared.", Toast.LENGTH_LONG).show() }
}

suspend fun shareEntry(context: Context, store: Store, key: String) = shareEntries(context, store, listOf(key))

/**
 * Unencrypted copies the person keeps: in Download/Arkly from Android 10, else in the [folder] they picked (Decision 970).
 * Returns how many failed; a half-written one is removed.
 */
suspend fun saveEntries(context: Context, store: Store, keys: List<String>, folder: Uri?): Int = withContext(Dispatchers.IO) {
    val resolver = context.contentResolver
    keys.count { key ->
        var made: Uri? = null
        runCatching {
            val one = leaving(store, key)
            val name = "${one.name}.${one.extension}"
            made = if (folder != null) {
                DocumentsContract.createDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(folder, DocumentsContract.getTreeDocumentId(folder)), one.type, name)
            } else if (Build.VERSION.SDK_INT >= 29) {
                resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                    put(MediaStore.MediaColumns.MIME_TYPE, one.type)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/Arkly")
                })
            } else null
            requireNotNull(resolver.openOutputStream(requireNotNull(made))).use { one.write(store, it) }
        }.onFailure {
            made?.let { uri -> runCatching { if (folder != null) DocumentsContract.deleteDocument(resolver, uri) else resolver.delete(uri, null, null) } }
        }.isFailure
    }
}
