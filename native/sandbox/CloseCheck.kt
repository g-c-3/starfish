// Compares closing and reviving accounts in the kits with the current app (Decision 858). Argument: the file close-fixtures.mjs wrote.
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.MoneyKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    fun check(name: String, ok: Boolean) { if (!ok) { println("FAIL $name"); failed++ } }
    val x = JSONObject(File(args[0]).readText())
    val keys = { o: JSONObject -> o.keys().asSequence().map { it as String }.toSet() }
    val cases = x.getJSONArray("cases")
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        val r = BalanceKit.balances(items)
        val want = c.getJSONArray("closed").let { a -> (0 until a.length()).map { a.getString(it) } }
        check("closed list #$i", r.closed.map { it.key }.sorted() == want)
        check("closed and listed apart #$i", r.closed.none { c -> r.accounts.any { it.key == c.key } })
        val det = c.getJSONObject("details")
        for (k in keys(det)) {
            val w = det.getJSONObject(k)
            val got = BalanceKit.latestDetails(items, k)
            val num = got?.let { if (it.isNull("number")) "" else it.optString("number") } ?: ""
            val notes = got?.let { if (it.isNull("notes")) "" else it.optString("notes") } ?: ""
            check("latest details #$i $k", num == w.getString("number") && notes == w.getString("notes"))
        }
    }
    val acts = x.getJSONArray("actions")
    for (i in 0 until acts.length()) {
        val a = acts.getJSONObject(i)
        val latest = if (a.isNull("latest")) null else a.getJSONObject("latest")
        val closed = if (a.isNull("closedAt")) null else a.getLong("closedAt")
        val got = MoneyKit.accountDetails(a.getString("account"), latest, closed, a.getLong("at"))
        val want = a.getJSONObject("json")
        check("details #$i", keys(want) == keys(got) && keys(want).all { k -> want.get(k).toString() == got.get(k).toString() })
        check("label #$i", MoneyKit.accountDetailsSummary() == a.getString("summary"))
    }
    println(if (failed == 0) "all ${cases.length()} lists and ${acts.length()} entries passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
