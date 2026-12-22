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

    class Match(val cleared: Long, val diff: Long, val hint: List<Int>)

    /** Statement matching (balance.js matchUp). [off]: indexes of the lines not on the statement; hint: one line, else two, that closes the difference. */
    fun matchUp(lines: List<Line>, close: Long, statement: Long, off: Set<Int>): Match {
        val moves = lines.indices.filter { lines[it].kind != "opening" && lines[it].delta != 0L }
        val cleared = close - moves.filter { it in off }.sumOf { lines[it].delta }
        val diff = statement - cleared
        fun flip(i: Int) = if (i in off) lines[i].delta else -lines[i].delta
        if (diff == 0L) return Match(cleared, 0, emptyList())
        moves.firstOrNull { flip(it) == diff }?.let { return Match(cleared, diff, listOf(it)) }
        val seen = HashMap<Long, Int>()
        for (i in moves) { seen[diff - flip(i)]?.let { return Match(cleared, diff, listOf(it, i)) }; seen[flip(i)] = i }
        return Match(cleared, diff, emptyList())
    }

    /** A line's words: title, then what else is known about it. */
    fun describe(line: Line): Pair<String, List<String>> {
        val d = line.entry ?: return "Opening balance" to emptyList()
        if (line.kind == "adjust") return "Balance correction" to listOf(MoneyKit.ADJUST_REASONS.firstOrNull { it.first == d.text("reason") }?.second.orEmpty(), d.text("note")).filter { it.isNotEmpty() }
        val kind = d.text("kind")
        val link = d.text("link")
        val label = link.ifEmpty { MoneyKit.ALL.firstOrNull { it.first == kind }?.second ?: kind }
        val across = line.role == "counter"
        // A move between two accounts reads by its own name and the other side: "Bill Payment to Hdfc", "Bill Payment from SBI" (Decision 879).
        val other = if (kind == "deposit" || kind == "withdrawal") d.text(if (across) "account" else "counter") else ""
        val name = if (other.isEmpty()) label else "$label ${if ((kind == "deposit") != across) "from" else "to"} $other"
        if (across) return name to emptyList()
        val tags = d.text("category").split(",").map { it.trim() }.filter { it.isNotEmpty() }.joinToString(", ")
        val person = d.text("person")
        return (if (person.isNotEmpty()) "$name · $person" else name) to listOf(listOf(line.method, tags).filter { it.isNotEmpty() }.joinToString(" · ")).filter { it.isNotEmpty() }
    }
}
