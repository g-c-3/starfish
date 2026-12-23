// CountKit.kt against src/js/moneyui.js askCount: the cases are made by count-fixtures.mjs.
import com.arkly.next.store.*
import java.io.File
import org.json.JSONArray

fun main(args: Array<String>) {
    val cases = JSONArray(File(args[0]).readText())
    var failed = 0
    for (n in 0 until cases.length()) {
        val c = cases.getJSONObject(n)
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        val picks = c.getJSONArray("picks")
        val flow = CountKit.Flow(c.getString("kind"), c.getString("method"), CountKit.choices(items), c.getJSONObject("defaults"), "")
        var step = flow.start()
        val asked = mutableListOf<String>()
        while (step.question != null) {
            val q = step.question!!
            val p = picks.getJSONObject(asked.size)
            asked.add(q.options.joinToString("|") { it.label })
            step = flow.pick(p.getInt("i") % q.options.size, q.canRemember && p.getBoolean("t"))
        }
        val a = step.answer!!
        val rem = a.remember?.let { (k, r) -> "$k=${r.getString("a")},${if (r.has("c")) r.getInt("c") else "-"}" } ?: ""
        val got = listOf(asked.joinToString(";"), a.account, a.counter ?: "", rem).joinToString(" / ")
        if (got != c.getString("want")) { if (failed < 5) println("FAIL $n ${c.getString("kind")}\n got  $got\n want ${c.getString("want")}"); failed++ }
    }
    // A move whose other side the person picked keeps it, and that account is not offered as the first side.
    val items = listOf("HDFC", "SBI", "axis").map { org.json.JSONObject().put("kind", "opening").put("account", it).put("acctType", "bank").put("amount", 1).put("at", 1) }
    val kept = CountKit.Flow("deposit", "", CountKit.choices(items), org.json.JSONObject(), "SBI")
    val first = kept.start().question!!
    val end = kept.pick(0, false).answer
    if (first.options.map { it.value } != listOf("axis", "HDFC") || end?.account != "axis" || end.counter != null) { println("FAIL picked other side"); failed++ }
    if (CountKit.needed("HDFC", false) || CountKit.needed("", true) || !CountKit.needed(" ", false)) { println("FAIL needed"); failed++ }
    println(if (failed == 0) "all ${cases.length()} questions passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
