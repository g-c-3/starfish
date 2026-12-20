// Compares MoneyKit.limitDetails, BalanceKit.limitOf and availableOf with the current app's money.js and acctdetails.js (Decision 864). Argument: the file limit-fixtures.mjs wrote.
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.MoneyKit
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    val x = JSONObject(File(args[0]).readText())
    val keys = { o: JSONObject -> o.keys().asSequence().map { it as String }.toSet() }
    val e = x.getJSONArray("entries")
    for (i in 0 until e.length()) {
        val c = e.getJSONObject(i)
        val from = if (c.isNull("from")) null else c.getLong("from")
        val got = runCatching { MoneyKit.limitDetails(c.getString("account"), c.getLong("to"), from, if (from == null) null else c.getString("reason"), c.getLong("at")) }
        if (got.isSuccess != c.getBoolean("ok")) { println("FAIL entry #$i: expected ok=${c.getBoolean("ok")} got ${got.exceptionOrNull() ?: got.getOrNull()}"); failed++; continue }
        if (!c.getBoolean("ok")) continue
        val want = c.getJSONObject("json"); val d = got.getOrThrow()
        if (!(keys(want) == keys(d) && keys(want).all { k -> want.get(k).toString() == d.get(k).toString() })) { println("FAIL entry #$i: want $want got $d"); failed++ }
    }
    val l = x.getJSONArray("lists")
    for (i in 0 until l.length()) {
        val c = l.getJSONObject(i)
        val items = (0 until c.getJSONArray("items").length()).map { c.getJSONArray("items").getJSONObject(it) }
        val got = BalanceKit.limitOf(items, c.getString("name"))
        val want = if (c.isNull("limit")) null else c.getLong("limit")
        if (got != want) { println("FAIL list #$i: want $want got $got"); failed++ }
    }
    val r: JSONArray = x.getJSONArray("left")
    for (i in 0 until r.length()) {
        val c = r.getJSONObject(i)
        if (BalanceKit.availableOf(c.getLong("limit"), c.getLong("spent")) != c.getLong("left")) { println("FAIL left #$i"); failed++ }
    }
    println(if (failed == 0) "all ${e.length()} entries, ${l.length()} lists and ${r.length()} remainders passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
