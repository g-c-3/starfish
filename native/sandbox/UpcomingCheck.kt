// Compares the Upcoming rules of MoneyKit with the current app's money.js. Argument: the file upcoming-fixtures.mjs wrote.
import com.arkly.next.store.MoneyKit
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

// Keys sorted, null kept, so two details compare as text.
fun canon(v: Any?): String = when (v) {
    is JSONObject -> (v.keys() as Iterator<*>).asSequence().map { it as String }.sorted().joinToString(",", "{", "}") { "\"$it\":" + canon(v.opt(it)) }
    is JSONArray -> (0 until v.length()).joinToString(",", "[", "]") { canon(v.opt(it)) }
    null, JSONObject.NULL -> "null"
    is String -> "\"$v\""
    is Number -> if (v.toDouble() == v.toLong().toDouble()) v.toLong().toString() else v.toString()
    else -> v.toString()
}

fun main(args: Array<String>) {
    var failed = 0
    fun check(name: String, ok: Boolean) { if (!ok) { println("FAIL $name"); failed++ } }
    val want = JSONObject(File(args[0]).readText())
    val cases = want.getJSONArray("cases")
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i); val d = c.getJSONObject("d"); val now = c.getLong("now")
        check("status $i", MoneyKit.status(d, now) == (if (c.isNull("status")) null else c.getString("status")))
        check("nextDue $i", MoneyKit.nextDue(d) == (if (c.isNull("nextDue")) null else c.getLong("nextDue")))
        val mp = MoneyKit.markPaid(d, now)
        if (c.isNull("mp")) check("markPaid refuses $i", mp == null)
        else {
            val w = c.getJSONObject("mp")
            check("markPaid $i", mp != null && canon(mp.paid) == canon(w.getJSONObject("paid")) && mp.inPlace == w.getBoolean("inPlace") &&
                (if (w.isNull("next")) mp.next == null else mp.next != null && canon(mp.next) == canon(w.getJSONObject("next"))))
        }
        check("setDone true $i", MoneyKit.setDone(d, true, now)?.let { canon(it) } == (if (c.isNull("sdDone")) null else canon(c.getJSONObject("sdDone"))))
        check("setDone false $i", MoneyKit.setDone(d, false, now)?.let { canon(it) } == (if (c.isNull("sdOpen")) null else canon(c.getJSONObject("sdOpen"))))
    }
    val after = want.getJSONArray("after")
    for (i in 0 until after.length()) {
        val a = after.getJSONObject(i)
        val day = if (a.isNull("day")) java.util.Calendar.getInstance().apply { timeInMillis = a.getLong("due") }.get(java.util.Calendar.DAY_OF_MONTH) else a.getInt("day")
        check("dueAfter $i", MoneyKit.dueAfter(a.getLong("due"), a.getString("repeat"), a.getInt("steps"), day) == (if (a.isNull("out")) null else a.getLong("out")))
    }
    println(if (failed == 0) "all ${cases.length() * 5 + after.length()} checks passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
