package com.arkly.next.store

import org.json.JSONObject

// One account's history (src/js/balance.js ledger and describeLine, Decisions 762, 877), pure JVM. Done Upcoming entries count; open ones do not.
object LedgerKit {
    /** [kind]: "opening", "adjust" or "move"; [entry] is null for the Opening balance. */
    class Line(val at: Long, val delta: Long, val balance: Long, val kind: String, val role: String, val method: String, val entry: JSONObject?)

    private fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)

    /** Oldest first, each with the balance after it; movements count from the day of the Opening balance. Empty for an unknown account. */
    fun lines(items: List<JSONObject>, key: String): List<Line> {
        val account = BalanceKit.accountsOf(items)[key] ?: return emptyList()
        val sign = if (BalanceKit.isOwed(account.type)) -1 else 1
        val opening = account.opening
        val floor = if (opening != null) BalanceKit.startOfDay(opening.second) else Long.MIN_VALUE
        val out = mutableListOf<Line>()
        if (opening != null) out.add(Line(opening.second, opening.first, 0, "opening", "", "", null))
        for (d in items) {
            if (d.text("kind") == "opening") continue
            if (d.text("kind") == "adjust") {
                val at = d.optLong("at")
                if (BalanceKit.key(d.text("account")) == key && at >= floor) out.add(Line(at, if (d.text("dir") == "up") d.optLong("amount") else -d.optLong("amount"), 0, "adjust", "", "", d))
                continue
            }
            for (e in BalanceKit.effectsOf(d)) if (BalanceKit.key(e.account) == key && e.at >= floor) out.add(Line(e.at, sign * e.delta, 0, "move", e.role, e.method, d))
        }
        var run = 0L
        return out.sortedBy { it.at }.map { run += it.delta; Line(it.at, it.delta, run, it.kind, it.role, it.method, it.entry) } // stable: ties keep their order
    }

    /** A line's words: title, then what else is known about it. */
    fun describe(line: Line): Pair<String, List<String>> {
        val d = line.entry ?: return "Opening balance" to emptyList()
        if (line.kind == "adjust") return "Balance correction" to listOf(MoneyKit.ADJUST_REASONS.firstOrNull { it.first == d.text("reason") }?.second.orEmpty(), d.text("note")).filter { it.isNotEmpty() }
        val kind = d.text("kind")
        val link = d.text("link")
        val label = link.ifEmpty { MoneyKit.ALL.firstOrNull { it.first == kind }?.second ?: kind }
        if (line.role == "counter") {
            if (d.text("account").isEmpty()) return label to emptyList() // no other side to name (the current app prints "undefined" here)
            val to = (if (kind == "deposit") "Transfer to " else "Transfer from ") + d.text("account")
            return if (link.isNotEmpty()) link to listOf(to) else to to listOf(label)
        }
        val tags = d.text("category").split(",").map { it.trim() }.filter { it.isNotEmpty() }.joinToString(", ")
        val person = d.text("person")
        val counter = d.text("counter")
        // The receiving side names where the money came from too (Decision 878).
        val other = if (counter.isEmpty()) "" else when (kind) { "deposit" -> "Transfer from $counter"; "withdrawal" -> "Transfer to $counter"; else -> "" }
        return (if (person.isNotEmpty()) "$label · $person" else label) to listOf(listOf(line.method, tags).filter { it.isNotEmpty() }.joinToString(" · "), other).filter { it.isNotEmpty() }
    }
}
