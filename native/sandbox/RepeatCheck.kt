// Compares RepeatKit with the output of the current app's reminders.js. Arguments: the file repeat-fixtures.mjs wrote.
// Run with the same time zone for both (TZ for node, -Duser.timezone for the JVM).
import com.arkly.next.store.RepeatKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    fun check(name: String, ok: Boolean) { if (!ok) { println("FAIL $name"); failed++ } }
    val want = JSONObject(File(args[0]).readText())
    val cases = want.getJSONArray("cases")
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val got = RepeatKit.nextOccurrences(c.getLong("fire"), c.getString("rule"), c.getLong("after"), c.getInt("count"))
        val out = c.getJSONArray("out")
        check("occurrences ${c.getString("rule")} ${c.getLong("fire")} after ${c.getLong("after")}", got.size == out.length() && got.indices.all { got[it] == out.getLong(it) })
    }
    val due = want.getJSONArray("due")
    for (i in 0 until due.length()) {
        val c = due.getJSONObject(i)
        check("due ${c.getString("rule")} ${c.getLong("fire")}", RepeatKit.nextDue(c.getLong("fire"), c.getString("rule"), c.getLong("now")) == c.getLong("out"))
    }
    // The ring rule has no counterpart in the current app: a one-off rings once; a series always has a next time.
    check("one-off ahead", RepeatKit.nextRing(5000, null, false, 1000) == 5000L)
    check("one-off rung", RepeatKit.nextRing(5000, null, true, 1000) == null)
    check("one-off past", RepeatKit.nextRing(500, null, false, 1000) == null)
    check("series past start", RepeatKit.nextRing(0, "daily", true, 86_400_000L * 3 + 5) != null)
    check("series never ends", RepeatKit.nextRing(0, "monthly", true, 86_400_000L * 400) != null)
    check("unknown rule acts as one-off", RepeatKit.nextRing(5000, "yearly", false, 1000) == 5000L)
    check("labels", RepeatKit.label("weekly") == "Repeats weekly" && RepeatKit.label(null) == "Does not repeat")
    println(if (failed == 0) "all ${cases.length() + due.length() + 7} checks passed (${want.getString("tz")})" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
