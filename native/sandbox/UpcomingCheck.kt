// Compares the Upcoming rules of MoneyKit with the current app's money.js. Argument: the file upcoming-fixtures.mjs wrote.
import com.arkly.next.store.MoneyKit
import com.arkly.next.store.UpcomingAlerts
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
    val banks = want.getJSONArray("banks")
    for (i in 0 until banks.length()) {
        val c = banks.getJSONObject(i); val b = c.getJSONObject("i")
        val got = runCatching { MoneyKit.details(b.getString("kind"), b.getLong("amount"), b.getString("category"), b.getString("method"), b.getString("person"), b.getLong("at"), null,
            b.getString("account"), null, b.getString("via"), b.getString("counter")) }.getOrNull()
        check("bank details $i", (got?.let { canon(it) }) == (if (c.isNull("out")) null else canon(c.getJSONObject("out").let { JSONObject(it.toString()) })))
        if (!c.isNull("summary")) check("bank summary $i", MoneyKit.summary(b.getString("kind"), b.getLong("amount"), b.getString("person").trim(), b.getString("category").trim(), b.getString("via")) == c.getString("summary"))
    }
    val adjusts = want.getJSONArray("adjusts")
    for (i in 0 until adjusts.length()) {
        val c = adjusts.getJSONObject(i); val a = c.getJSONObject("i")
        val from = if (a.has("from")) a.getLong("from") else null
        val to = if (a.has("to")) a.getLong("to") else null
        val got = runCatching { MoneyKit.adjustDetails(a.getString("account"), a.getString("dir") == "up", a.getLong("amount"), a.getString("reason"), a.getString("note"), a.getLong("at"), from, to) }.getOrNull()
        check("adjust $i", (got?.let { canon(it) }) == (if (c.isNull("out")) null else canon(c.getJSONObject("out"))))
        if (got != null) check("adjust summary $i", MoneyKit.adjustSummary(a.getString("dir") == "up", a.getLong("amount"), a.getString("account")) == c.getString("summary"))
    }
    val ups = want.getJSONArray("ups")
    for (i in 0 until ups.length()) {
        val c = ups.getJSONObject(i); val u = c.getJSONObject("i")
        val rep = if (u.has("repeat")) u.getString("repeat") else null
        val got = runCatching { MoneyKit.details(u.getString("kind"), u.getLong("amount"), u.getString("category"), u.getString("method"), u.getString("person"), u.getLong("at"), u.getLong("due"),
            "", rep, "", "", if (u.has("until")) u.getLong("until") else null, !(u.has("notify") && !u.getBoolean("notify"))) }.getOrNull()
        check("upcoming details $i", (got?.let { canon(it) }) == (if (c.isNull("out")) null else canon(c.getJSONObject("out"))))
    }
    val moves = want.getJSONArray("moves")
    for (i in 0 until moves.length()) {
        val c = moves.getJSONObject(i)
        val got = MoneyKit.reschedule(c.getJSONObject("d"), c.getLong("to"))
        check("reschedule $i", (got?.let { canon(it) }) == (if (c.isNull("out")) null else canon(c.getJSONObject("out"))))
    }
    val edits = want.getJSONArray("edits")
    for (i in 0 until edits.length()) {
        val c = edits.getJSONObject(i); val n = c.getJSONObject("nv"); val old = c.getJSONObject("old")
        val rep = n.getString("repeat").ifEmpty { null }
        val got = runCatching { MoneyKit.edit(old, n.getString("kind"), n.getLong("amount"), n.getString("category"), n.getString("method"), n.getString("person"),
            if (n.isNull("due")) null else n.getLong("due"), n.getString("account"), rep, n.getString("via"), n.getString("counter"), if (n.isNull("until")) null else n.getLong("until"), n.getBoolean("notify")) }.getOrNull()
        check("edit $i", (got?.let { canon(it) }) == (if (c.isNull("out")) null else canon(c.getJSONObject("out"))))
    }
    // Keys the form does not own survive an edit, and an entry marked done stays done.
    val keep = MoneyKit.edit(JSONObject("""{"v":1,"kind":"spent","amount":100,"category":"","method":"","at":5,"cur":"USD","link":"x"}"""), "spent", 200, "A", "", "", null, "", null, "", "", null, true)
    check("edit keeps unknown keys", keep.optString("cur") == "USD" && keep.optString("link") == "x" && keep.getLong("at") == 5L && keep.getLong("amount") == 200L)
    val doneOne = MoneyKit.edit(JSONObject("""{"v":1,"kind":"topay","amount":100,"category":"","method":"","at":5,"person":"","due":1000000000000,"doneAt":1000000500000}"""), "topay", 100, "", "", "", 1000000000000L, "", null, "", "", null, true)
    check("edit keeps done", doneOne.optLong("doneAt") == 1000000500000L)
    val dones = want.getJSONArray("dones")
    for (i in 0 until dones.length()) {
        val c = dones.getJSONObject(i); val n = c.getJSONObject("nv")
        val got = runCatching { MoneyKit.editDone(c.getJSONObject("old"), n.getString("kind"), n.getLong("amount"), n.getString("category"), n.getString("method"), n.getString("person"), "", "", "") }.getOrNull()
        check("edit done $i", (got?.let { canon(it) }) == (if (c.isNull("out")) null else canon(c.getJSONObject("out"))))
    }
    val alerts = want.getJSONArray("alerts")
    for (i in 0 until alerts.length()) {
        val c = alerts.getJSONObject(i); val rows = c.getJSONArray("rows"); val out = c.getJSONArray("out")
        val got = UpcomingAlerts.alerts((0 until rows.length()).map { rows.getJSONObject(it).let { r -> r.getString("id") to JSONObject(r.getString("money_json")) } }, c.getLong("now"))
        check("alerts count $i", got.size == out.length())
        for (j in 0 until minOf(got.size, out.length())) {
            val w = out.getJSONObject(j)
            check("alert $i.$j", got[j].id == w.getString("id") && got[j].at == w.getLong("at") && got[j].title == w.getString("title") && got[j].body == w.getString("body"))
        }
    }
    println(if (failed == 0) "all ${cases.length() * 5 + after.length() + banks.length() + adjusts.length() + alerts.length() + ups.length() + moves.length() + edits.length() + dones.length()}+ checks passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
