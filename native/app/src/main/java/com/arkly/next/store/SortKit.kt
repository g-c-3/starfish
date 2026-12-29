package com.arkly.next.store

import java.text.Collator

// The orders of Search and Recently deleted, as the current app's (src/js/browse.js; native, 970). Pure JVM.
object SortKit {
    val MODES = listOf("new" to "Newest", "old" to "Oldest", "az" to "A to Z", "za" to "Z to A")

    fun <T> sorted(list: List<T>, mode: String, name: (T) -> String, time: (T) -> Long): List<T> = when (mode) {
        "old" -> list.sortedBy(time)
        "az" -> list.sortedWith { a, b -> byName(name(a), name(b)) }
        "za" -> list.sortedWith { a, b -> byName(name(b), name(a)) }
        else -> list.sortedByDescending(time)
    }

    /** Letter case and accents aside, and a run of digits read as its number. */
    fun byName(a: String, b: String): Int {
        val words = Collator.getInstance().apply { strength = Collator.PRIMARY }
        val x = PARTS.findAll(a).map { it.value }.toList()
        val y = PARTS.findAll(b).map { it.value }.toList()
        for (i in 0 until minOf(x.size, y.size)) {
            val p = x[i]
            val q = y[i]
            val order = if (p[0] in '0'..'9' && q[0] in '0'..'9') {
                val m = p.trimStart('0')
                val n = q.trimStart('0')
                if (m.length != n.length) m.length - n.length else m.compareTo(n)
            } else words.compare(p, q)
            if (order != 0) return order.coerceIn(-1, 1)
        }
        return (x.size - y.size).coerceIn(-1, 1)
    }

    private val PARTS = Regex("[0-9]+|[^0-9]+")
}
