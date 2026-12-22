package com.arkly.next.store

import java.io.File

// The unencrypted copy made for Share (the Statement's PDF) does not stay (Decision 890), pure JVM.
object SharedCopy {
    const val KEEP = 10 * 60_000L // time for the receiving app to read it

    /** Deletes the files of [dir] older than [KEEP]; one dated further ahead than that (the clock was turned back) goes too. */
    fun dropOld(dir: File, now: Long) {
        dir.listFiles()?.filter { Math.abs(now - it.lastModified()) > KEEP }?.forEach { it.delete() }
    }
}
