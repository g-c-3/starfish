// MoneyKit.openUpcoming against src/js/moneysettings.js openUpcoming: the cases are made by upcoming-fixtures.mjs.
import com.arkly.next.store.MoneyKit
import java.io.File
import org.json.JSONArray

fun main(args: Array<String>) {
    val cases = JSONArray(File(args[0]).readText())
    var failed = 0
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        val got = MoneyKit.openUpcoming(items).joinToString(",") { it.optString("n") }
        if (got != c.getString("want")) failed++
    }
    // Month groups and the seven-day count (Decision 894), on fixed dates.
    fun at(y: Int, m: Int, d: Int, h: Int = 0) = java.util.GregorianCalendar(y, m - 1, d, h, 0).timeInMillis
    fun pay(n: String, due: Long, done: Boolean = false) = org.json.JSONObject().put("n", n).put("kind", "topay").put("due", due).put("doneAt", if (done) 1L else 0L)
    val now = at(2026, 12, 28, 15)
    val list = listOf(pay("feb", at(2027, 2, 19)), pay("none", 0L), pay("today", at(2026, 12, 28)), pay("late", at(2026, 12, 27)),
        pay("seventh", at(2027, 1, 4)), pay("eighth", at(2027, 1, 5)), pay("paid", at(2026, 12, 29), true))
    if (MoneyKit.dueSoon(list, now) != 2) { println("FAIL due soon ${MoneyKit.dueSoon(list, now)}"); failed++ }
    val groups = MoneyKit.byMonth(list).map { (k, v) -> k to v.joinToString(",") { it.optString("n") } }
    val want = listOf(at(2026, 12, 1) to "late,today", at(2027, 1, 1) to "seventh,eighth", at(2027, 2, 1) to "feb", null to "none")
    if (groups != want) { println("FAIL months $groups"); failed++ }
    println(if (failed == 0) "all ${cases.length()} upcoming lists passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
