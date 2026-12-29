// Compares BulkName.plan and SortKit.since with the current app's. Argument: the file bulkname-fixtures.mjs wrote. Also checks a note's retitle.
import com.arkly.next.store.BulkName
import com.arkly.next.store.NoteStyleKit
import com.arkly.next.store.SortKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    var total = 0
    fun check(ok: Boolean, say: () -> String) { total++; if (!ok) { if (failed < 6) println("FAIL ${say()}"); failed++ } }
    val root = JSONObject(File(args[0]).readText())
    val cases = root.getJSONArray("cases")
    for (k in 0 until cases.length()) {
        val c = cases.getJSONObject(k)
        val o = c.getJSONObject("o")
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { a.getJSONObject(it).getString("id") to a.getJSONObject(it).getString("label") } }
        val got = BulkName.plan(items, BulkName.Rule(o.getString("mode"), o.getString("base"), o.getString("start"), o.getInt("minDigits"), o.getString("joiner"),
            o.getString("numberAt") == "before", o.getString("order") == "name", o.getString("prefix"), o.getString("suffix"), o.getString("find"), o.getString("replaceWith"),
            o.getBoolean("matchCase"), o.getString("caseMode")))
        val want = c.getJSONArray("plan")
        check(got.size == want.length() && got.indices.all { val w = want.getJSONArray(it); got[it].id == w.getString(0) && got[it].new == w.getString(1) && got[it].problem == w.getString(2) }) {
            "$k $o want=$want got=${got.map { listOf(it.id, it.new, it.problem) }}"
        }
    }
    val periods = root.getJSONArray("periods")
    for (k in 0 until periods.length()) {
        val p = periods.getJSONObject(k)
        val got = SortKit.since(p.getString("p"), p.getLong("now"))
        check(got == if (p.isNull("since")) null else p.getLong("since")) { "period $p got=$got" }
    }
    // A renamed note keeps its words and styles, and its Title line is the new name.
    val marks = IntArray(5).also { it[0] = NoteStyleKit.BOLD; it[1] = NoteStyleKit.BOLD }
    for (raw in listOf("", "hello", NoteStyleKit.join("hello", marks, "Old", false), NoteStyleKit.join("hello", marks, "", false))) {
        val before = NoteStyleKit.split(raw)
        val after = NoteStyleKit.split(NoteStyleKit.retitled(raw, "New name"))
        check(after.text == before.text && after.marks.contentEquals(before.marks) && after.title == "New name" && after.named) { "retitle $raw" }
        check(NoteStyleKit.titleField(after, "New name") == "New name") { "title field $raw" }
    }
    // A reminder's words follow its name only where they were the name.
    check(BulkName.bodyAfter("reminder", "Call", "Call", "Ring") == "Ring") { "reminder words" }
    check(BulkName.bodyAfter("reminder", "Call\nabout rent", "Call", "Ring") == "Call\nabout rent") { "longer words kept" }
    check(BulkName.bodyAfter("voice", "Call", "Call", "Ring") == "Call") { "other kinds kept" }
    println(if (failed == 0) "all $total checks passed" else "$failed of $total failed")
}
