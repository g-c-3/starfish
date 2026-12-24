package com.arkly.next

import android.content.Context
import android.net.Uri
import com.arkly.next.store.Store
import java.io.ByteArrayOutputStream
import java.io.File

/** The one audio file picked to ring (Decision 904). It and its name are sealed in the Shelf; a plain copy exists only while it plays. */
object ReminderAudio {
    private const val FILE = "remindersound"
    private const val NAME = "remindersound_name"
    private const val MAX = 12 * 1024 * 1024 // as the current app

    fun name(store: Store): String? = store.alone {
        if (!store.hasFile(FILE)) null else ByteArrayOutputStream().also { store.readFile(NAME, it) }.toString("UTF-8")
    }

    /** Keeps a copy of the file at [uri]; an earlier one stays until the new one is whole. */
    fun keep(context: Context, store: Store, uri: Uri, name: String): String = store.alone {
        store.openFile(FILE).use { out ->
            var total = 0L
            context.contentResolver.openInputStream(uri)!!.use { input ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    total += n
                    require(total <= MAX) { "too large" }
                    out.write(buffer, 0, n)
                }
            }
            require(total > 0) { "empty" }
        }
        store.openFile(NAME).use { it.write(name.toByteArray(Charsets.UTF_8)) }
        store.keepFile(FILE)
        store.keepFile(NAME)
        name
    }

    fun plain(context: Context, store: Store): File? = store.alone {
        if (!store.hasFile(FILE)) null
        else File.createTempFile("ring-", ".audio", context.cacheDir).also { f -> f.outputStream().use { store.readFile(FILE, it) } }
    }
}
