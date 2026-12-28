package com.arkly.next.store

// Search as the current app's substring pass does it (src/js/db.js, searchEntries; native, 963). Pure JVM.
object SearchKit {
    /** What an entry is found by: its name, its words without the style line, and its description. */
    fun text(label: String, body: String, description: String) = "$label ${body.substringBefore(STYLE_MARK)} $description"

    /** Every word of [query] stands somewhere in [text], in any order; no words match everything. */
    fun matches(text: String, query: String) = query.split(SPACES).all { text.contains(it, ignoreCase = true) }

    private val SPACES = Regex("[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]+")
}
