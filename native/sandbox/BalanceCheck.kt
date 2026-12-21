// Compares BalanceKit with the output of the current app's balance.js on generated entries. Argument: the file balance-fixtures.mjs wrote.
import com.arkly.next.store.BalanceKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    val cases = JSONObject(File(args[0]).readText()).getJSONArray("cases")
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        val got = BalanceKit.balances(items)
        val want = c.getJSONObject("out")
        val wa = want.getJSONArray("accounts")
        var ok = got.accounts.size == wa.length() && got.unassignedMoves == want.getJSONObject("unassigned").getInt("moves") && got.unassignedNet == want.getJSONObject("unassigned").getLong("net")
        if (ok) for (j in 0 until wa.length()) {
            val w = wa.getJSONObject(j); val g = got.accounts[j]
            val wo = if (w.isNull("opening")) null else w.getJSONObject("opening")
            ok = ok && g.key == w.getString("key") && g.name == w.getString("name") && g.type == w.getString("type") && g.balance == w.getLong("balance") && g.moves == w.getInt("moves") &&
                (if (wo == null) g.opening == null else g.opening?.first == wo.getLong("amount") && g.opening?.second == wo.getLong("at"))
        }
        val later = c.getJSONArray("later")
        val exp = BalanceKit.balances(items, true).accounts
        ok = ok && exp.size == later.length() && exp.indices.all { exp[it].balance == later.getLong(it) }
        if (!ok) { println("FAIL case $i"); failed++ }
    }
    println(if (failed == 0) "all ${cases.length()} cases passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
