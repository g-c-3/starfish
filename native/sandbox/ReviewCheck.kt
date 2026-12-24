// ReviewKit.kt against src/js/balance.js unassignedOf and app.js reviewUnassigned, and RenameKit.openingAfter against money.js: the cases are made by review-fixtures.mjs.
import com.arkly.next.store.*
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

fun same(a: Any?, b: Any?): Boolean = when {
    a is JSONObject && b is JSONObject -> a.length() == b.length() && a.keys().asSequence().map { it.toString() }.all { b.has(it) && same(a.get(it), b.get(it)) }
    a is JSONArray && b is JSONArray -> a.length() == b.length() && (0 until a.length()).all { same(a.get(it), b.get(it)) }
    else -> a?.toString() == b?.toString()
}

private fun want(old: JSONObject, n: Int) = JSONObject(old.toString()).put("n", n).put("at", old.getLong("at") + n)

fun main(args: Array<String>) {
    val x = JSONObject(File(args[0]).readText())
    var failed = 0
    fun fail(text: String) { if (failed < 5) println("FAIL $text"); failed++ }
    val reviews = x.getJSONArray("reviews")
    var asked = 0
    for (n in 0 until reviews.length()) {
        val c = reviews.getJSONObject(n)
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { JSONObject(a.getJSONObject(it).toString()).put("_id", it.toString()) } }
        val runs = c.getJSONArray("runs")
        val rows = ReviewKit.unassigned(items)
        val ids = (0 until runs.length()).map { runs.getJSONObject(it).getString("id") }
        if (rows.map { it.getString("_id") } != ids) { fail("$n rows ${rows.map { it.getString("_id") }} want $ids"); continue }
        rows.forEachIndexed { i, d ->
            val want = runs.getJSONObject(i)
            val picks = want.getJSONArray("picks")
            val run = ReviewKit.Run(d, CountKit.choices(items)).start()
            val questions = mutableListOf<String>()
            while (run.question != null) {
                val q = run.question!!
                val index = picks.getInt(questions.size) % q.options.size
                questions.add(q.options.joinToString("|") { it.label })
                run.pick(index)
            }
            asked++
            d.remove("_id")
            val got = run.result(d)
            val after = if (want.isNull("after")) null else want.getJSONObject("after")
            if (questions.joinToString(";") != want.getString("asked") || !(if (after == null) got == null else got != null && same(got, after))) fail("$n/$i got $questions $got want ${want.getString("asked")} $after")
        }
    }
    val openings = x.getJSONArray("openings")
    for (n in 0 until openings.length()) {
        val c = openings.getJSONObject(n)
        val old = c.getJSONObject("old")
        val h = c.getJSONObject("change")
        val change = RenameKit.Opening(h.getLong("amount"), h.getInt("days"), h.getString("party"), if (h.isNull("total")) null else h.getLong("total"), h.getString("purpose"))
        val got = RenameKit.openingAfter(old, "New", change)
        // What is shown unchanged writes nothing; a moved day or another amount does.
        val asIs = RenameKit.Opening(old.getLong("amount"), 0, "", null, "")
        if (RenameKit.differs(old, asIs) || !RenameKit.differs(old, RenameKit.Opening(asIs.amount, 1, "", null, "")) || !RenameKit.differs(old, RenameKit.Opening(asIs.amount + 1, 0, "", null, ""))) fail("opening $n differs")
        if (RenameKit.openingOf(listOf(want(old, 2), want(old, 1)), "OLD")?.getInt("n") != 2) fail("opening $n in force")
        c.getJSONObject("want").put("v", 1) // added by Money.toJson when stored
        if (!same(got, c.getJSONObject("want"))) fail("opening $n got $got want ${c.getJSONObject("want")}")
    }
    println(if (failed == 0) "$asked reviews and ${openings.length()} openings passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
