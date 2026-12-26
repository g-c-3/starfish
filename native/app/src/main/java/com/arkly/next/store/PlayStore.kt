package com.arkly.next.store

import java.io.ByteArrayOutputStream

// Where each recording was left and how long it is, sealed as Shelf files (Decisions 895, 934). Call off the screen's thread.

fun Store.playState(id: String): PlayKit.State? = alone {
    val name = PlayKit.stateFile(id)
    if (!hasFile(name)) null else PlayKit.read(String(ByteArrayOutputStream().also { readFile(name, it) }.toByteArray(), Charsets.UTF_8))
}

fun Store.savePlayState(id: String, state: PlayKit.State): Unit = alone {
    val name = PlayKit.stateFile(id)
    openFile(name).use { it.write(PlayKit.write(state).toByteArray(Charsets.UTF_8)) }
    keepFile(name)
}

/** The bytes of a stored recording, opened in memory; null when it has none. */
fun Store.recording(id: String): ByteArray? = alone {
    val e = get(id) ?: return@alone null
    val name = if (e.isNull("shelf_file")) "" else e.optString("shelf_file")
    if (name.isEmpty() || !hasFile(name)) null else ByteArrayOutputStream().also { readFile(name, it) }.toByteArray()
}
