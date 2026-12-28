// Compares ListKit with the current app's lists. Argument: the file list-fixtures.mjs wrote.
import com.arkly.next.store.ListKit
import com.arkly.next.store.NoteStyleKit
import com.arkly.next.store.STYLE_MARK
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    var total = 0
    fun check(name: String, ok: Boolean) { total++; if (!ok) { if (failed < 8) println("FAIL $name"); failed++ } }
    fun form(raw: String): String {
        val i = raw.lastIndexOf(STYLE_MARK)
        if (i < 0) return raw
        return raw.substring(0, i) + "|" + JSONObject(raw.substring(i + STYLE_MARK.length)).getJSONArray("s")
    }
    // Go to line: the start of each line, and past either end the end's line.
    listOf("", "a", "a\nbb\n\nc", "\n\n", "x\n").forEach { t ->
        val from = t.split("\n").runningFold(0) { at, l -> at + l.length + 1 }.dropLast(1)
        for (n in 0..from.size + 2) check("line $n of ${t.length}", ListKit.lineStart(t, n) == from[n.coerceIn(1, from.size) - 1])
    }
    val cases = JSONObject(File(args[0]).readText()).getJSONArray("cases")
    for (k in 0 until cases.length()) {
        val c = cases.getJSONObject(k)
        val note = NoteStyleKit.split(c.getString("start"))
        var text = note.text
        var marks = note.marks
        var a = c.getJSONArray("sel").getInt(0)
        var b = c.getJSONArray("sel").getInt(1)
        val steps = c.getJSONArray("steps")
        for (i in 0 until steps.length()) {
            val s = steps.getJSONObject(i)
            val kind = s.getString("kind")
            val r = if (kind == "tab") ListKit.tab(text, marks, a, b) else if (kind.isEmpty()) ListKit.reindent(text, marks, a, b, s.getString("indent")) else ListKit.apply(text, marks, a, b, kind, s.getString("indent"))
            if (r != null) { text = r.text; marks = r.marks; a = r.start; b = r.end }
            val made = form(NoteStyleKit.join(text, marks, "", false))
            val want = form(s.getString("raw"))
            val sel = s.getJSONArray("sel")
            val same = made == want && (r != null) == s.getBoolean("changed") && a == sel.getInt(0) && b == sel.getInt(1)
            check("case $k step $i $kind: $made [$a,$b] / $want [${sel.getInt(0)},${sel.getInt(1)}]", same)
            if (!same) break
        }
    }
    println(if (failed == 0) "all $total checks passed" else "$failed of $total failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
