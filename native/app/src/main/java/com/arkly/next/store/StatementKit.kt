package com.arkly.next.store

import java.text.Collator
import java.util.Calendar
import org.json.JSONObject

// The period totals of src/js/statement.js (Decision 883). One currency per call. Month rows and all time (Decision 884). Custom periods (Decision 885), account figures (Decision 886), account lines and repayments (Decision 888), what the PDF adds (Decision 889), account number digits (Decision 890).
object StatementKit {
    class Due(val total: Long, val open: Long, val overdue: Long, val done: Long)
    class Month(val y: Int, val m: Int, val spent: Long, val received: Long, val count: Int, val deposit: Long, val withdrawal: Long, val toPay: Long, val toReceive: Long)
    class Account(val name: String, val label: String, val type: String, val open: Long, val moneyIn: Long, val moneyOut: Long, val close: Long, val lines: List<LedgerKit.Line>) { val count get() = lines.size }
    class Repayment(val at: Long, val type: String, val from: String, val to: String, val amount: Long)
    class Model(val range: LongRange, val depositsVia: List<Pair<String, Long>>, val withdrawalsVia: List<Pair<String, Long>>, val unassigned: Int, val repayments: List<Repayment>, val accounts: List<Account>, val months: List<Month>, val entries: List<JSONObject>, val spent: Long, val received: Long, val deposits: Long, val withdrawals: Long,
                val toPay: Due, val toReceive: Due, val tags: List<Pair<String, Long>>, val spentBy: List<Pair<String, Long>>, val receivedBy: List<Pair<String, Long>>)

    private const val NONE = "Not stated"
    private val PAYING = listOf("Repayment", "Bill Payment", "Top-up")
    private fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)
    private fun upcoming(d: JSONObject) = d.text("kind") == "topay" || d.text("kind") == "toreceive"
    fun timeOf(d: JSONObject) = d.optLong(if (upcoming(d)) "due" else "at")

    fun range(y: Int, m: Int?, startMonth: Int = 0): LongRange { // a year begins at the accounting year's month
        val c = Calendar.getInstance().apply { clear(); set(y, m ?: startMonth, 1) }
        val start = c.timeInMillis
        c.add(if (m == null) Calendar.YEAR else Calendar.MONTH, 1)
        return start until c.timeInMillis
    }

    private fun startOfDay(at: Long) = BalanceKit.startOfDay(at)
    private fun dayAfter(at: Long) = Calendar.getInstance().apply { timeInMillis = startOfDay(at); add(Calendar.DAY_OF_YEAR, 1) }.timeInMillis

    /** Two times in either order, both days included. */
    fun between(from: Long, to: Long): LongRange = startOfDay(minOf(from, to)) until dayAfter(maxOf(from, to))

    /** [chosen] null: all time, from the first entry's day to today or the last entry's. */
    fun build(items: List<JSONObject>, chosen: LongRange?, now: Long): Model {
        val own = items.filter { it.text("kind") !in listOf("opening", "adjust", "details", "limit") }
        val range = chosen ?: (startOfDay(own.minOfOrNull { timeOf(it) } ?: now) until dayAfter(maxOf(now, own.maxOfOrNull { timeOf(it) } ?: now)))
        val list = own.filter { timeOf(it) in range }
            .sortedWith(compareBy<JSONObject> { timeOf(it) }.thenBy { it.optLong("at") })
        fun sum(kind: String) = list.filter { it.text("kind") == kind }.sumOf { it.optLong("amount") }
        fun due(kind: String): Due {
            val a = list.filter { it.text("kind") == kind }
            fun by(s: String) = a.filter { MoneyKit.status(it, now) == s }.sumOf { it.optLong("amount") }
            return Due(a.sumOf { it.optLong("amount") }, by("open"), by("overdue"), by("done"))
        }
        val tags = HashMap<String, Long>(); val out = HashMap<String, Long>(); val into = HashMap<String, Long>()
        fun add(m: HashMap<String, Long>, k: String, n: Long) { m[k] = (m[k] ?: 0) + n }
        for (d in list) {
            val kind = d.text("kind")
            if (kind != "spent" && kind != "received") continue
            d.text("category").split(',').map { it.trim() }.filter { it.isNotEmpty() }.forEach { add(tags, it, d.optLong("amount")) }
            val split = d.optJSONArray("splits")
            val parts = if (split != null && split.length() > 0) (0 until split.length()).map { split.getJSONObject(it) } else listOf(d)
            parts.forEach { add(if (kind == "spent") out else into, it.text("method").ifEmpty { NONE }, it.optLong("amount")) }
        }
        val words = Collator.getInstance()
        fun rank(m: Map<String, Long>) = m.entries.sortedWith(Comparator { a, b -> if (a.value != b.value) b.value.compareTo(a.value) else words.compare(a.key, b.key) }).map { it.key to it.value }
        val months = ArrayList<Month>() // only when the period is longer than a month
        val c = Calendar.getInstance().apply { timeInMillis = range.first; set(Calendar.DAY_OF_MONTH, 1) }
        val last = Calendar.getInstance().apply { timeInMillis = range.last }
        fun index(x: Calendar) = x.get(Calendar.YEAR) * 12 + x.get(Calendar.MONTH)
        if (index(last) > index(c)) while (index(c) <= index(last)) {
            val y = c.get(Calendar.YEAR); val m = c.get(Calendar.MONTH)
            val span = range(y, m)
            val of = list.filter { timeOf(it) in span }
            fun part(kind: String) = of.filter { it.text("kind") == kind }.sumOf { it.optLong("amount") }
            months.add(Month(y, m, part("spent"), part("received"), of.size, part("deposit"), part("withdrawal"), part("topay"), part("toreceive")))
            c.add(Calendar.MONTH, 1)
        }
        val order = listOf("cash", "bank", "credit", "prepaid", "loan", "finance")
        val accounts = BalanceKit.accountsOf(items).values.mapNotNull { a ->
            val all = LedgerKit.lines(items, a.key)
            val open = all.lastOrNull { it.at < range.first }?.balance ?: 0L
            val of = all.filter { it.at in range }
            if (of.isEmpty() && open == 0L) null else a to Account(a.name, BalanceKit.shownName(items, a.name), a.type, open, of.filter { it.delta > 0 }.sumOf { it.delta }, -of.filter { it.delta < 0 }.sumOf { it.delta }, of.lastOrNull()?.balance ?: open, of)
        }.sortedWith(Comparator { x, y -> if (x.first.type != y.first.type) order.indexOf(x.first.type) - order.indexOf(y.first.type) else words.compare(x.second.name, y.second.name) }).map { it.second }
        // Money paid towards a card, a loan or a prepaid card, listed on its own.
        val known = BalanceKit.accountsOf(items)
        fun named(n: String) = known[BalanceKit.key(n)]?.let { BalanceKit.shownName(items, it.name) } ?: n.ifEmpty { NONE }
        val repayments = list.filter { it.text("kind") == "deposit" && it.text("link").ifEmpty { it.text("method") } in PAYING }
            .map { Repayment(it.optLong("at"), it.text("link").ifEmpty { it.text("method") }, named(it.text("counter")), named(it.text("account")), it.optLong("amount")) }
        val viaIn = HashMap<String, Long>(); val viaOut = HashMap<String, Long>()
        for (d in list) if (MoneyKit.isBank(d.text("kind"))) add(if (d.text("kind") == "deposit") viaIn else viaOut, d.text("via").ifEmpty { NONE }, d.optLong("amount"))
        val unassigned = own.sumOf { d -> BalanceKit.effectsOf(d).count { it.account.isEmpty() && it.at in range } }
        return Model(range, rank(viaIn), rank(viaOut), unassigned, repayments, accounts, months, list, sum("spent"), sum("received"), sum("deposit"), sum("withdrawal"), due("topay"), due("toreceive"), rank(tags), rank(out), rank(into))
    }
}
