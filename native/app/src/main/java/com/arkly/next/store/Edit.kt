package com.arkly.next.store

import org.json.JSONObject

// Editing and the 30-day bin, as in the current app (src/js/db.js): a delete only marks the entry (Decision 833).
private const val KEEP_MS = 30L * 24 * 60 * 60 * 1000
const val STYLE_MARK = "\n\u2063\u2063\u2063" // src/js/notestyle.js: what follows marks places in the text

fun Store.change(id: String, edit: (JSONObject) -> Unit): Unit = alone {
    val entry = get(id) ?: error("the entry is gone")
    edit(entry)
    put(id, entry.put("updated_at", System.currentTimeMillis()))
}

/** New names by id, all or none. A note's Title line takes the name too. */
fun Store.rename(names: List<Pair<String, String>>): Unit = alone {
    transaction {
        names.forEach { (id, name) ->
            change(id) { e ->
                e.put("label", name)
                if (e.optString("type") == "note") e.put("body_text", NoteStyleKit.retitled(if (e.isNull("body_text")) "" else e.optString("body_text"), name))
            }
        }
    }
}

fun Store.bin(id: String) = change(id) { it.put("deleted_at", System.currentTimeMillis()) }
fun Store.unbin(id: String) = change(id) { it.remove("deleted_at") }

fun Store.forever(id: String): Unit = alone {
    val file = get(id)?.optString("shelf_file").orEmpty()
    remove(id) // the row first: a file left behind is harmless, a row without its file is not
    if (file.isNotEmpty()) deleteFile(file)
    deleteMapsOf(id) // saved map tiles go with a location
    deleteFile(PlayKit.stateFile(id))
}

/** Deleted entries as id to label, newest first; those past 30 days are removed. */
fun Store.binned(): List<Triple<String, String, Long>> {
    val found = mutableListOf<Triple<String, String, Long>>()
    each { id, e -> if (!e.isNull("deleted_at")) found.add(Triple(id, e.optString("label"), e.optLong("deleted_at"))) }
    val (old, kept) = found.partition { System.currentTimeMillis() - it.third > KEEP_MS }
    old.forEach { forever(it.first) }
    return kept.sortedByDescending { it.third } // id, label, when deleted
}
