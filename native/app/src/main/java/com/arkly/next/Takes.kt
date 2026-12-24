package com.arkly.next

import android.content.Context
import android.media.MediaMetadataRetriever
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import com.arkly.next.store.Store
import java.io.File
import java.text.SimpleDateFormat
import java.util.Collections
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

/**
 * Recordings not yet saved (Decision 901). A take is never just deleted: it is saved, moved to Recently deleted when the person
 * discards it, or saved as an Autosave note when the page or the app goes away under it.
 */
object Takes {
    /** Rises when a take was stored outside its page, so the lists are read again. */
    var stored by mutableIntStateOf(0)

    private val open = Collections.synchronizedSet(HashSet<String>()) // takes a page still owns

    private fun folder(context: Context) = File(context.noBackupFilesDir, "takes").apply { mkdirs() }

    fun create(context: Context) = File(folder(context), "rec-${java.util.UUID.randomUUID()}.m4a").also { open.add(it.path) }

    fun autoName(at: Long) = "Autosave " + SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date(at))

    private fun playable(file: File) = runCatching {
        val m = MediaMetadataRetriever()
        try { m.setDataSource(file.path); (m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLong() ?: 0L) > 0 } finally { m.release() }
    }.getOrDefault(false)

    /** Stores a take on its own thread, which outlives the page; a failure leaves the file for the next start. */
    fun keep(store: Store, file: File, label: String, note: String, binned: Boolean) {
        thread {
            synchronized(this) {
                if (file.exists() && file.length() > 0) runCatching { saveVoice(store, file, label.ifBlank { autoName(file.lastModified()) }, note, binned) }.onSuccess { stored++ }
            }
            open.remove(file.path)
        }
    }

    /** Takes left by a closed app. One the system cut off while recording cannot be played and is removed. */
    fun recover(context: Context, store: Store) {
        folder(context).listFiles()?.filter { it.path !in open }?.forEach { file ->
            synchronized(this) {
                if (!file.exists()) return@synchronized
                if (playable(file)) runCatching { saveVoice(store, file, autoName(file.lastModified()), "", false) }.onSuccess { stored++ }
                else file.delete()
            }
        }
    }
}
