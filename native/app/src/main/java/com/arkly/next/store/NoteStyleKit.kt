package com.arkly.next.store

import org.json.JSONArray
import org.json.JSONObject

// A note's styles and name, as the current app keeps them (src/js/notestyle.js, notestyle-cm.js; Decision 943). Pure JVM.
object NoteStyleKit {
    const val BOLD = 1
    const val ITALIC = 2
    const val UNDERLINE = 4
    private const val COLOUR = 3 // the colour sits in the bits above: 1 red, 2 green, 3 blue
    private const val COLOURS = "rgb"

    /** [marks] holds each character's styles; [title] is the Title line, [named] set when the name came from Rename. */
    class Note(val text: String, val marks: IntArray, val title: String, val named: Boolean)

    fun colour(mark: Int) = mark shr COLOUR // 0 for none

    fun split(raw: String): Note {
        val i = raw.lastIndexOf(STYLE_MARK)
        val plain = { Note(raw, IntArray(raw.length), "", false) }
        if (i < 0) return plain()
        val o = runCatching { JSONObject(raw.substring(i + STYLE_MARK.length)) }.getOrNull() ?: return plain()
        val text = raw.substring(0, i)
        val marks = IntArray(text.length)
        val spans = o.optJSONArray("s") ?: JSONArray()
        for (n in 0 until spans.length()) {
            val p = spans.optJSONArray(n) ?: continue
            val kind = p.opt(0) as? String ?: continue
            val from = (p.opt(1) as? Number)?.toInt() ?: continue
            val to = (p.opt(2) as? Number)?.toInt() ?: continue
            if (from < 0 || from >= to || to > text.length) continue
            val colour = if (kind == "c") COLOURS.indexOf(p.opt(3) as? String ?: "?") + 1 else 0
            val bit = when (kind) { "b" -> BOLD; "i" -> ITALIC; "u" -> UNDERLINE; "c" -> colour shl COLOUR; else -> 0 }
            if (bit == 0) continue
            for (c in from until to) marks[c] = if (kind == "c") (marks[c] and 7) or bit else marks[c] or bit
        }
        return Note(text, marks, o.opt("t") as? String ?: "", o.optInt("n") == 1)
    }

    /** The stored text: the words, then one last line holding the styles and the Title, when there is any. */
    fun join(text: String, marks: IntArray, title: String, named: Boolean): String {
        val found = mutableListOf<Triple<Int, Int, String>>() // from, to, kind with its colour letter
        fun runs(value: (Int) -> Int, kind: (Int) -> String) {
            var from = 0
            for (i in 1..text.length) if (i == text.length || value(marks[i]) != value(marks[from])) {
                if (value(marks[from]) != 0) found.add(Triple(from, i, kind(value(marks[from]))))
                from = i
            }
        }
        if (text.isNotEmpty()) {
            listOf(BOLD to "b", ITALIC to "i", UNDERLINE to "u").forEach { (bit, k) -> runs({ it and bit }) { k } }
            runs({ colour(it) }) { "c" + COLOURS[it - 1] }
        }
        val spans = JSONArray()
        found.sortedWith(compareBy({ it.first }, { it.second }, { it.third })).forEach { (from, to, k) ->
            val p = JSONArray().put(k.substring(0, 1)).put(from).put(to)
            spans.put(if (k.length > 1) p.put(k.substring(1)) else p)
        }
        if (spans.length() == 0 && title.isEmpty() && !named) return text
        val o = JSONObject().put("v", 1).put("s", spans)
        if (title.isNotEmpty()) o.put("t", title)
        if (named) o.put("n", 1)
        return text + STYLE_MARK + o
    }

    /** The stored text with its Title line set to [name], so a rename from a list holds (Decisions 417, 971). */
    fun retitled(raw: String, name: String): String = split(raw).let { join(it.text, it.marks, name, true) }

    /** The styles after [old] became [new] with the cursor at [cursor]: they move with the text and do not grow at their edges. */
    fun edited(old: String, marks: IntArray, new: String, cursor: Int): IntArray {
        var end = 0
        while (end < minOf(old.length, new.length - cursor.coerceIn(0, new.length)) && old[old.length - 1 - end] == new[new.length - 1 - end]) end++
        var start = 0
        while (start < minOf(old.length, new.length) - end && old[start] == new[start]) start++
        val cut = old.length - end
        return splice(marks, start, cut, new.length - old.length + cut - start)
    }

    /** The styles after [from, to) was replaced by [length] characters. */
    fun splice(marks: IntArray, from: Int, to: Int, length: Int): IntArray {
        // Typing over styled text keeps what all of it had; typing between takes only what runs on both sides.
        val sides = if (to > from) (from until to).toList() else if (from > 0 && to < marks.size) listOf(from - 1, to) else emptyList()
        var inside = 0
        if (sides.isNotEmpty()) {
            inside = sides.fold(7) { all, i -> all and marks[i] }
            if (sides.all { colour(marks[it]) == colour(marks[sides[0]]) }) inside = inside or (colour(marks[sides[0]]) shl COLOUR)
        }
        return IntArray(marks.size - (to - from) + length) { i -> if (i < from) marks[i] else if (i >= from + length) marks[i - length + to - from] else inside }
    }

    /** The start of a note for its grid card (Decisions 415, 416, 425): 320 characters from the first line with text, no run of more than two breaks. */
    fun preview(raw: String): Note {
        val note = split(raw)
        val words = note.text
        var lead = 0
        while (lead < words.length && blank(words[lead])) lead++
        val start = words.lastIndexOf('\n', lead - 1) + 1
        var end = minOf(words.length, start + 320)
        if (end > start && words[end - 1].isHighSurrogate()) end--
        val text = StringBuilder()
        val marks = mutableListOf<Int>()
        var breaks = 0
        for (i in start until end) {
            breaks = if (words[i] == '\n') breaks + 1 else 0
            if (breaks > 2) continue
            text.append(words[i])
            marks.add(note.marks[i])
        }
        var size = text.length
        while (size > 0 && blank(text[size - 1])) size--
        return Note(text.substring(0, size), marks.subList(0, size).toIntArray(), note.title, note.named)
    }

    // JavaScript's white space.
    private fun blank(c: Char) = c in "\t\n\u000B\u000C\r \u00A0\u1680\u2028\u2029\u202F\u205F\u3000\uFEFF" || c in '\u2000'..'\u200A'

    /** Where [query] stands in [text], left to right without overlap. */
    fun find(text: String, query: String, matchCase: Boolean): List<Int> =
        if (query.isEmpty()) emptyList() else generateSequence(text.indexOf(query, 0, !matchCase)) { text.indexOf(query, it + query.length, !matchCase) }.takeWhile { it >= 0 }.toList()

    /** The text and styles with the [length] characters at each of [places] replaced by [with]. */
    fun replace(text: String, marks: IntArray, places: List<Int>, length: Int, with: String): Pair<String, IntArray> {
        var out = text
        var styles = marks
        places.sortedDescending().forEach { at ->
            out = out.substring(0, at) + with + out.substring(at + length)
            styles = splice(styles, at, at + length, with.length)
        }
        return out to styles
    }

    /** Whether all of [from, to) has [bit], or colour [colour] (1 to 3) when [bit] is 0. */
    fun covered(marks: IntArray, from: Int, to: Int, bit: Int, colour: Int = 0) =
        from < to && to <= marks.size && (from until to).all { if (bit != 0) marks[it] and bit != 0 else colour(marks[it]) == colour }

    /** A style button on a selection: on unless all of it has the style. A colour comes with bold (Decision 355). */
    fun toggle(marks: IntArray, from: Int, to: Int, bit: Int, colour: Int = 0): IntArray {
        val on = covered(marks, from, to, bit, colour)
        val out = marks.copyOf()
        for (i in from until minOf(to, out.size)) out[i] =
            if (bit != 0) { if (on) out[i] and bit.inv() else out[i] or bit }
            else if (on) out[i] and 7 else (out[i] and 7) or (colour shl COLOUR) or BOLD
        return out
    }

    private fun firstWords(text: String) = text.split(Regex("[\\s\\u00A0\\uFEFF]+")).filter { it.isNotEmpty() }.take(3).joinToString(" ")

    /** The Title line is the name; with none, the first three words; with nothing at all, Untitled (Decisions 407, 417). */
    fun name(title: String, text: String) = title.trim().ifEmpty { firstWords(text).ifEmpty { "Untitled" } }.take(120)

    /** What the Title field opens with: the name too, when it is not just the first words. */
    fun titleField(note: Note, label: String) = note.title.ifEmpty { if (note.named || label != firstWords(note.text)) label else "" }
}
