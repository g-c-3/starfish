package com.arkly.next.store

// Names for several entries at once, as the current app builds them (src/js/bulkrename.js planRename, Decision 303; native, 971). Pure JVM.
object BulkName {
    const val MAX = 120

    class Rule(
        val mode: String = "number", // "number", "text" or "replace"
        val base: String = "", val start: String = "1", val digits: Int = 0, val joiner: String = " ", val before: Boolean = false, val byName: Boolean = false,
        val prefix: String = "", val suffix: String = "",
        val find: String = "", val with: String = "", val matchCase: Boolean = false,
        val letters: String = "keep", // "keep", "lower", "upper" or "title"
    )

    /** [problem] is "", "empty" or "too long". */
    class Plan(val id: String, val old: String, val new: String, val problem: String)

    /** [items] are id to name, in list order; the result is in the order the names are given. */
    fun plan(items: List<Pair<String, String>>, r: Rule): List<Plan> {
        val list = if (r.mode == "number" && r.byName) items.sortedWith { a, b -> SortKit.byName(a.second, b.second) } else items
        val start = (r.start.trim().toLongOrNull() ?: 0L).coerceIn(0L, 999999L)
        val width = maxOf(r.digits, (start + list.size - 1).toString().length)
        return list.mapIndexed { i, (id, old) ->
            val made = when (r.mode) {
                "number" -> {
                    val number = (start + i).toString().padStart(width, '0')
                    val base = r.base.trim()
                    if (base.isEmpty()) number else if (r.before) "$number${r.joiner}$base" else "$base${r.joiner}$number"
                }
                "text" -> r.prefix + old + r.suffix
                else -> if (r.find.isEmpty()) old else old.replace(r.find, r.with, ignoreCase = !r.matchCase)
            }
            val cased = when (r.letters) {
                "lower" -> made.lowercase()
                "upper" -> made.uppercase()
                "title" -> title(made)
                else -> made
            }
            val name = cased.split(SPACES).filter { it.isNotEmpty() }.joinToString(" ")
            Plan(id, old, name, if (name.isEmpty()) "empty" else if (name.length > MAX) "too long" else "")
        }
    }

    /** The stored text after a change of name: a note's Title line, and a reminder's words where they were only the old name (Decisions 971, 972). */
    fun bodyAfter(type: String, body: String, old: String, new: String) = when {
        type == "note" -> NoteStyleKit.retitled(body, new)
        type == "reminder" && body == old -> new
        else -> body
    }

    // A capital after the start, a space or one of _ - . ( [
    private fun title(s: String): String {
        val out = StringBuilder()
        var first = true
        val low = s.lowercase()
        var i = 0
        while (i < low.length) {
            val code = low.codePointAt(i)
            val one = String(Character.toChars(code))
            out.append(if (first && Character.isLetter(code)) one.uppercase() else one)
            first = SPACES.matches(one) || one == "_" || one == "-" || one == "." || one == "(" || one == "["
            i += Character.charCount(code)
        }
        return out.toString()
    }

    // JavaScript's white space.
    private val SPACES = Regex("[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]+")
}
