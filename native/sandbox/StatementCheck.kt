// JVM check of StatementKit.kt against statement.js (node native/sandbox/statement-fixtures.mjs <out.json>, after ledger-fixtures.mjs).
import com.arkly.next.store.StatementKit
import java.io.File
import org.json.JSONArray

fun main(args: Array<String>) {
    val cases = JSONArray(File(args[0]).readText())
    var failed = 0
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        val s = StatementKit.build(items, if (c.getBoolean("days")) StatementKit.between(c.getLong("from"), c.getLong("to")) else if (c.getBoolean("all")) null else StatementKit.range(c.getInt("y"), c.getInt("m").takeIf { it >= 0 }, c.getInt("sm")), c.getLong("now"))
        fun due(d: StatementKit.Due) = listOf(d.total, d.open, d.overdue, d.done).joinToString(",")
        fun rank(r: List<Pair<String, Long>>) = r.joinToString(";") { "${it.first}=${it.second}" }
        val got = listOf(s.entries.size, s.spent, s.received, s.deposits, s.withdrawals, due(s.toPay), due(s.toReceive), rank(s.tags), rank(s.spentBy), rank(s.receivedBy), s.accounts.joinToString(";") { "${it.label},${it.open},${it.moneyIn},${it.moneyOut},${it.close},${it.count}" }, s.accounts.joinToString(";") { a -> a.lines.joinToString(",") { "${it.at}/${it.delta}/${it.balance}/${it.kind}" } }, rank(s.depositsVia), rank(s.withdrawalsVia), s.unassigned, s.repayments.joinToString(";") { "${it.at},${it.type},${it.from},${it.to},${it.amount}" }, s.months.joinToString(";") { "${it.y},${it.m},${it.spent},${it.received},${it.count},${it.deposit},${it.withdrawal},${it.toPay},${it.toReceive}" }).joinToString("|")
        if (got != c.getString("want")) { if (failed == 0) println("FAIL case $i\nwant ${c.getString("want")}\ngot  $got"); failed++ }
    }
    println(if (failed == 0) "all ${cases.length()} statements passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
