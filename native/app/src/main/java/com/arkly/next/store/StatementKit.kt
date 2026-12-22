package com.arkly.next.store

import java.text.Collator
import java.util.Calendar
import org.json.JSONObject

// The period totals of src/js/statement.js (Decision 883). One currency per call. Not ported: account books, repayments, months, custom periods.
object StatementKit {
    class Due(val total: Long, val open: Long, val overdue: Long, val done: Long)
    class Model(val entries: List<JSONObject>, val spent: Long, val received: Long, val deposits: Long, val withdrawals: Long,
                val toPay: Due, val toReceive: Due, val tags: List<Pair<String, Long>>, val spentBy: List<Pair<String, Long>>, val receivedBy: List<Pair<String, Long>>)

    private const val NONE = "Not stated"
    private fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)
    private fun upcoming(d: JSONObject) = d.text("kind") == "topay" || d.text("kind") == "toreceive"
    fun timeOf(d: JSONObject) = d.optLong(if (upcoming(d)) "due" else "at")

    fun range(y: Int, m: Int?): LongRange {
        val c = Calendar.getInstance().apply { clear(); set(y, m ?: 0, 1) }
        val start = c.timeInMillis
        c.add(if (m == null) Calendar.YEAR else Calendar.MONTH, 1)
        return start until c.timeInMillis
    }

    fun build(items: List<JSONObject>, range: LongRange, now: Long): Model {
        val list = items.filter { it.text("kind") !in listOf("opening", "adjust", "details", "limit") && timeOf(it) in range }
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
        return Model(list, sum("spent"), sum("received"), sum("deposit"), sum("withdrawal"), due("topay"), due("toreceive"), rank(tags), rank(out), rank(into))
    }
}
