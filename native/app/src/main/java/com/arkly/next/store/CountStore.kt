package com.arkly.next.store

import java.io.ByteArrayOutputStream
import org.json.JSONObject

// The remembered choices hold account names, so they are a sealed file of the Shelf like its other files (Decision 895):
// a change of level reseals them. A file that cannot be read is an error, so it is never replaced by a partial one.
private const val FILE = "count-defaults"

fun countDefaults(store: Store): JSONObject = store.alone {
    if (!store.hasFile(FILE)) JSONObject() else JSONObject(ByteArrayOutputStream().also { store.readFile(FILE, it) }.toString("UTF-8"))
}

/** Sets one remembered choice, or forgets it when [rec] is null; a null [key] forgets all. */
fun setCountDefault(store: Store, key: String?, rec: JSONObject?): Unit = store.alone {
    val all = if (key == null) JSONObject() else countDefaults(store)
    if (key != null) if (rec == null) all.remove(key) else all.put(key, rec)
    store.openFile(FILE).use { it.write(all.toString().toByteArray(Charsets.UTF_8)) }
    store.keepFile(FILE)
}
