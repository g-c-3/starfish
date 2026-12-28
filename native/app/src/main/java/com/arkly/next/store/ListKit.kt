package com.arkly.next.store

// A note's lists, as the current app writes them (src/js/codeeditor.js, Decisions 414 and 421; native, 950). Pure JVM.
object ListKit {
    /** The text, styles and selection after a list change. */
    class Result(val text: String, val marks: IntArray, val start: Int, val end: Int)

    private val SIGNS = mapOf("dot" to "\u2022", "circle" to "\u25CB", "square" to "\u25AA", "arrow" to "\u2192", "dash" to "\u2013", "check" to "\u2713")

    // JavaScript's white space, written out: the JVM and Android disagree on what \s holds.
    private const val SPACE = "[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]"
    private val MARK = Regex("^($SPACE*)(?:[\\u2022\\u25CB\\u25AA\\u2192\\u2013\\u2713]|[0-9]+\\.|[a-zA-Z]\\.|(?=[ivx])x{0,3}(?:ix|iv|v?i{0,3})\\.|(?=[IVX])X{0,3}(?:IX|IV|V?I{0,3})\\.)$SPACE")
    private val LEAD = Regex("^$SPACE*")
    private val BLANK = Regex("^$SPACE*$")
    private val OURS = Regex("[\\u2002\\u2003]")

    /** Origin is four en spaces, Full two em spaces: both 2 em wide. */
    private fun space(indent: String) = when (indent) { "origin" -> "\u2002".repeat(4); "full" -> "\u2003".repeat(2); else -> "" }

    private fun roman(n: Int): String {
        if (n >= 40) return n.toString()
        var left = n
        val out = StringBuilder()
        listOf(10 to "x", 9 to "ix", 5 to "v", 4 to "iv", 1 to "i").forEach { (v, r) -> while (left >= v) { out.append(r); left -= v } }
        return out.toString()
    }

    private fun letters(n: Int): String {
        var left = n
        var out = ""
        while (left > 0) { left -= 1; out = ('a' + left % 26) + out; left /= 26 }
        return out
    }

    fun marker(kind: String, n: Int): String = SIGNS[kind] ?: when (kind) {
        "num" -> "$n."
        "romanS" -> "${roman(n)}."
        "romanB" -> "${roman(n).uppercase(java.util.Locale.ROOT)}."
        "alphaS" -> "${letters(n)}."
        else -> "${letters(n).uppercase(java.util.Locale.ROOT)}."
    }

    private class Line(val from: Int, val text: String)
    private class Change(val from: Int, val to: Int, val insert: String)

    // The non-blank lines of the selection; a selection ending at a line start leaves that line out.
    private fun lines(text: String, start: Int, end: Int): List<Line> {
        val from = minOf(start, end)
        var to = maxOf(start, end)
        fun head(at: Int) = if (at == 0) 0 else text.lastIndexOf('\n', at - 1) + 1
        if (to > from && to == head(to) && head(to) > head(from)) to -= 1
        val out = mutableListOf<Line>()
        var at = head(from)
        while (true) {
            val stop = text.indexOf('\n', at).let { if (it < 0) text.length else it }
            val line = text.substring(at, stop)
            if (!BLANK.matches(line)) out.add(Line(at, line))
            if (stop >= to || stop == text.length) return out
            at = stop + 1
        }
    }

    /** [kind] is a marker's name or "none"; the style the lines already have is taken off. Null when nothing changes. */
    fun apply(text: String, marks: IntArray, start: Int, end: Int, kind: String, indent: String): Result? {
        val lines = lines(text, start, end)
        var remove = kind == "none"
        if (!remove) remove = lines.indices.all { i -> lines[i].text.startsWith("${marker(kind, i + 1)} ", LEAD.find(lines[i].text)!!.value.length) }
        val changes = lines.mapIndexedNotNull { i, l ->
            val m = MARK.find(l.text)
            val lead = m?.groupValues?.get(1) ?: LEAD.find(l.text)!!.value
            val cut = if (m == null) 0 else m.value.length - lead.length
            val next = (if (remove) "" else space(indent)) + lead.replace(OURS, "") + (if (remove) "" else "${marker(kind, i + 1)} ")
            if (l.text.substring(0, lead.length + cut) == next) null else Change(l.from, l.from + lead.length + cut, next)
        }
        return change(text, marks, start, end, changes)
    }

    /** Re-indents the lines of the selection that already are list points. */
    fun reindent(text: String, marks: IntArray, start: Int, end: Int, indent: String): Result? {
        val changes = lines(text, start, end).mapNotNull { l ->
            val lead = MARK.find(l.text)?.groupValues?.get(1) ?: return@mapNotNull null
            val next = space(indent) + lead.replace(OURS, "")
            if (lead == next) null else Change(l.from, l.from + lead.length, next)
        }
        return change(text, marks, start, end, changes)
    }

    /** Tab (Decision 422): four spaces at the cursor; with a selection, in front of it, and over several lines at the start of each. */
    fun tab(text: String, marks: IntArray, start: Int, end: Int): Result? {
        val from = minOf(start, end)
        var to = maxOf(start, end)
        if (to > from && text[to - 1] == '\n') to -= 1
        if (text.substring(from, to).indexOf('\n') >= 0) return change(text, marks, start, end, lines(text, start, end).map { Change(it.from, it.from, TAB) })
        return Result(text.substring(0, from) + TAB + text.substring(from), NoteStyleKit.splice(marks, from, from, TAB.length), start + TAB.length, end + TAB.length)
    }

    private const val TAB = "    "

    /** Where line [line], counted from 1, begins; a number past either end is the end's line. */
    fun lineStart(text: String, line: Int): Int {
        var at = 0
        for (i in 1 until line) { val next = text.indexOf('\n', at); if (next < 0) break; at = next + 1 }
        return at
    }

    private fun change(text: String, marks: IntArray, start: Int, end: Int, changes: List<Change>): Result? {
        if (changes.isEmpty()) return null
        var words = text
        var styles = marks
        // Where a place lands; [after] is its side of text put in at it, as the current app's editor moves a selection.
        fun moved(at: Int, c: Change, after: Boolean): Int = when {
            at < c.from -> at
            at == c.from -> if (after && c.from == c.to) at + c.insert.length else at
            at >= c.to -> at + c.insert.length - (c.to - c.from)
            else -> if (after) c.from + c.insert.length else c.from
        }
        var a = minOf(start, end)
        var b = maxOf(start, end)
        val empty = a == b
        // Last line first, so the places of the earlier ones still hold.
        changes.asReversed().forEach { c ->
            words = words.substring(0, c.from) + c.insert + words.substring(c.to)
            // The current app moves a style over a replaced stretch as typing over it does, after a save and reopen.
            styles = NoteStyleKit.splice(styles, c.from, c.to, c.insert.length)
            a = moved(a, c, !empty)
            b = moved(b, c, false)
            if (empty) b = a
        }
        return Result(words, styles, if (start <= end) a else b, if (start <= end) b else a)
    }
}
