// Compares LedgerKit with the current app's balance.js on generated entries. Argument: the file ledger-fixtures.mjs wrote.
import com.arkly.next.store.LedgerKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    var total = 0
    val cases = JSONObject(File(args[0]).readText()).getJSONArray("cases")
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        val got = LedgerKit.lines(items, c.getString("key")).map { l -> val (t, m) = LedgerKit.describe(l); listOf(l.at, l.delta, l.balance, l.kind, t, m.joinToString("|")).joinToString("~") }
        val want = c.getJSONArray("lines").let { a -> (0 until a.length()).map { a.getString(it) } }
        total += want.size
        val all = c.getJSONArray("items").let { arr -> (0 until arr.length()).map { arr.getJSONObject(it) } }
        val ls = LedgerKit.lines(all, c.getString("key"))
        val off = c.getJSONArray("off").let { arr -> (0 until arr.length()).map { arr.getInt(it) }.toSet() }
        val m = LedgerKit.matchUp(ls, ls.lastOrNull()?.balance ?: 0L, c.getLong("statement"), off)
        val mine = (listOf(m.cleared, m.diff) + m.hint.map { it.toLong() }).joinToString(",")
        if (mine != c.getString("match")) { if (failed == 0) println("FAIL match $i want ${c.getString("match")} got $mine"); failed++ }
        if (got != want) { if (failed == 0) println("FAIL case $i\nwant $want\ngot  $got"); failed++ }
    }
    println(if (failed == 0) "all ${cases.length()} histories ($total lines) passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
