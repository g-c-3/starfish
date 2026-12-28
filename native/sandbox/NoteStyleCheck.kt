// Compares NoteStyleKit with the current app's note styles. Argument: the file note-fixtures.mjs wrote.
import com.arkly.next.store.NoteStyleKit
import com.arkly.next.store.STYLE_MARK
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    var total = 0
    fun check(name: String, ok: Boolean) { total++; if (!ok) { if (failed < 8) println("FAIL $name"); failed++ } }
    // The same words, spans, Title and name flag; key order in the JSON is free.
    fun form(raw: String): String {
        val i = raw.lastIndexOf(STYLE_MARK)
        if (i < 0) return raw
        val o = JSONObject(raw.substring(i + STYLE_MARK.length))
        return raw.substring(0, i) + "|" + o.getJSONArray("s") + "|" + o.optString("t") + "|" + o.optInt("n")
    }
    val peeks = JSONObject(File(args[0]).readText()).getJSONArray("peeks")
    for (k in 0 until peeks.length()) {
        val p = peeks.getJSONObject(k)
        val got = NoteStyleKit.preview(p.getString("raw"))
        val marks = p.getJSONArray("marks")
        check("preview $k text", got.text == p.getString("text"))
        check("preview $k marks", got.marks.toList() == List(marks.length()) { marks.getInt(it) })
    }
    val cases = JSONObject(File(args[0]).readText()).getJSONArray("cases")
    for (k in 0 until cases.length()) {
        val c = cases.getJSONObject(k)
        var text = c.getString("start")
        var marks = IntArray(text.length)
        val steps = c.getJSONArray("steps")
        for (i in 0 until steps.length()) {
            val s = steps.getJSONObject(i)
            val t = s.optJSONArray("toggle")
            if (t != null) {
                val kind = t.getString(2)
                val bit = mapOf("b" to 1, "i" to 2, "u" to 4)[kind] ?: 0
                marks = NoteStyleKit.toggle(marks, t.getInt(0), t.getInt(1), bit, if (bit == 0) "rgb".indexOf(t.getString(3)) + 1 else 0)
            } else {
                val new = s.getString("text")
                marks = NoteStyleKit.edited(text, marks, new, s.getInt("cursor"))
                text = new
            }
            val made = NoteStyleKit.join(text, marks, if (k % 3 != 0) "" else "T \"1\"", k % 5 == 0)
            val same = form(made) == form(s.getString("raw"))
            check("case $k step $i: ${form(made)} / ${form(s.getString("raw"))}", same)
            if (!same) break
        }
        val last = NoteStyleKit.split(steps.getJSONObject(steps.length() - 1).getString("raw"))
        check("round $k", form(NoteStyleKit.join(last.text, last.marks, last.title, last.named)) == form(steps.getJSONObject(steps.length() - 1).getString("raw")))
        check("name $k", NoteStyleKit.name("", text) == c.getString("name") || text != last.text)
    }
    check("find", NoteStyleKit.find("aaAa", "aa", false) == listOf(0, 2) && NoteStyleKit.find("aaAa", "aa", true) == listOf(0) && NoteStyleKit.find("x", "", false).isEmpty())
    NoteStyleKit.replace("ab ab", intArrayOf(1, 1, 0, 0, 2), listOf(0, 3), 2, "xyz").let { (t, m) ->
        check("replace $t ${m.toList()}", t == "xyz xyz" && m.toList() == listOf(1, 1, 1, 0, 0, 0, 0))
    }
    println(if (failed == 0) "all $total checks passed" else "$failed of $total failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
