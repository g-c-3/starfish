// Compares ReminderTabKit and RepeatKit.lastAtOrBefore with the current app. Arguments: the file remindertab-fixtures.mjs wrote.
// Run with the same time zone for both (TZ for node, -Duser.timezone for the JVM).
import com.arkly.next.store.ReminderTabKit
import com.arkly.next.store.RepeatKit
import org.json.JSONObject
import java.io.File
import java.util.Locale

fun main(args: Array<String>) {
    Locale.setDefault(Locale.US)
    var failed = 0
    var total = 0
    fun check(name: String, ok: Boolean) { total++; if (!ok) { if (failed < 10) println("FAIL $name"); failed++ } }
    val want = JSONObject(File(args[0]).readText())
    fun each(key: String, run: (JSONObject) -> Unit) = want.getJSONArray(key).let { a -> for (i in 0 until a.length()) run(a.getJSONObject(i)) }
    each("lists") { c ->
        val now = c.getLong("now")
        val log = c.getJSONArray("log")
        val list = c.getJSONArray("rows").let { a -> (0 until a.length()).map { i ->
            val r = a.getJSONObject(i)
            ReminderTabKit.Rem(r.getLong("fire_at"), if (r.isNull("repeat_rule")) null else r.getString("repeat_rule"), r.getLong("completed_at"), r.getLong("snoozed_until"), r.getLong("updated_at"),
                (0 until log.length()).map { log.getJSONObject(it) }.filter { it.getString("entry_id") == r.getString("id") }.map { it.getLong("due_at") to it.getLong("closed_at") })
        } }
        for (tab in ReminderTabKit.TABS) {
            val got = ReminderTabKit.rows(list, tab, now).map { listOf(it.index.toLong(), it.at, it.due ?: 0L) }
            val out = c.getJSONObject("tabs").getJSONArray(tab)
            val exp = (0 until out.length()).map { i -> out.getJSONArray(i).let { listOf(it.getLong(0), it.getLong(1), it.getLong(2)) } }
            check("$tab at $now: $got / $exp", got == exp)
        }
    }
    each("heads") { c ->
        val now = c.getLong("now"); val ms = c.getLong("ms")
        check("back $now $ms ${c.getString("back")}", ReminderTabKit.heading(ms, now, false) == c.getString("back"))
        check("forward $now $ms ${c.getString("forward")}", ReminderTabKit.heading(ms, now, true) == c.getString("forward"))
    }
    each("last") { c -> check("last ${c.getString("rule")} ${c.getLong("fire")}", (RepeatKit.lastAtOrBefore(c.getLong("fire"), c.getString("rule"), c.getLong("now")) ?: 0L) == c.getLong("out")) }
    println(if (failed == 0) "all $total checks passed" else "$failed of $total failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
