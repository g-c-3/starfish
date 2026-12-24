package com.arkly.next

import android.content.Context
import android.media.MediaMetadataRetriever
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import com.arkly.next.store.AdtsKit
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

    private val open = Collections.synchronizedSet(HashSet<String>()) // takes a page still owns, without the extension

    private fun folder(context: Context) = File(context.noBackupFilesDir, "takes").apply { mkdirs() }

    /** A new take, recorded as an AAC stream: what reached storage plays even if the app is killed (Decision 902). */
    fun create(context: Context) = File(folder(context), "rec-${java.util.UUID.randomUUID()}.aac").also { open.add(it.nameWithoutExtension) }

    /** A take the page gives up on stays on storage for the next start. */
    fun release(take: File) { open.remove(take.nameWithoutExtension) }

    /** Forces what was recorded so far to storage, against a flat battery. */
    fun sync(file: File) = runCatching { file.inputStream().use { it.fd.sync() } }.isSuccess

    /** The take as an M4A, made from its stream once; null, removing the empty stream, when nothing was recorded. */
    fun finish(take: File): File? = synchronized(this) {
        val made = File(take.parentFile, take.nameWithoutExtension + ".m4a")
        if (take == made) return made.takeIf { it.exists() }
        if (!take.exists()) return made.takeIf { it.exists() }
        val part = File(take.parentFile, take.nameWithoutExtension + ".part")
        if (!made.exists()) {
            val found = try { AdtsKit.wrap(take, part) } catch (e: Exception) { part.delete(); throw e }
            if (!found) { take.delete(); return null }
            part.setLastModified(take.lastModified())
            check(part.renameTo(made)) { "the take could not be kept" }
        }
        take.delete()
        made
    }

    fun autoName(at: Long) = "Autosave " + SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date(at))

    private fun playable(file: File) = runCatching {
        val m = MediaMetadataRetriever()
        try { m.setDataSource(file.path); (m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLong() ?: 0L) > 0 } finally { m.release() }
    }.getOrDefault(false)

    /** Stores a take on its own thread, which outlives the page; a failure leaves the file for the next start. */
    fun keep(store: Store, file: File, label: String, note: String, binned: Boolean) {
        thread {
            synchronized(this) {
                runCatching {
                    val made = finish(file) ?: return@runCatching
                    saveVoice(store, made, label.ifBlank { autoName(made.lastModified()) }, note, binned)
                    stored++
                }
            }
            open.remove(file.nameWithoutExtension)
        }
    }

    /** Takes left by a closed app, one cut off while recording included. */
    fun recover(context: Context, store: Store) {
        // Streams first: each becomes an M4A, so none is stored twice.
        folder(context).listFiles()?.filter { it.nameWithoutExtension !in open }?.sortedBy { it.extension != "aac" }?.forEach { left ->
            synchronized(this) {
                if (!left.exists()) return@synchronized
                if (left.extension == "part") { left.delete(); return@synchronized }
                runCatching {
                    val file = (if (left.extension == "aac") finish(left) else left) ?: return@runCatching
                    // An M4A from an older build that was cut off while recording cannot be played.
                    if (playable(file)) { saveVoice(store, file, autoName(file.lastModified()), "", false); stored++ } else file.delete()
                }
            }
        }
    }
}
