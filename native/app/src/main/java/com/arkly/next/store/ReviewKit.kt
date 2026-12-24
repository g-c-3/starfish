package com.arkly.next.store

import org.json.JSONObject

// Entries with a movement linked to no account and what a choice writes to one (src/js/balance.js unassignedOf, src/js/app.js
// reviewUnassigned, Decisions 782, 899), pure JVM. Nothing is remembered.
object ReviewKit {
    /** One thing to ask about: a whole entry, or one part of a split payment. */
    class Part(val method: String, val amount: Long)

    private fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)
    private fun isSplit(d: JSONObject) = (d.optJSONArray("splits")?.length() ?: 0) > 1

    /** Newest first, by the day done, else the day made. */
    fun unassigned(items: List<JSONObject>): List<JSONObject> =
        items.filter { d -> BalanceKit.effectsOf(d).any { it.account.isEmpty() } }
            .sortedByDescending { if (it.optLong("doneAt") != 0L) it.optLong("doneAt") else it.optLong("at") }

    fun parts(d: JSONObject): List<Part> {
        val splits = d.optJSONArray("splits")
        return if (splits != null && splits.length() > 1) (0 until splits.length()).map { val p = splits.getJSONObject(it); Part(p.text("method"), p.optLong("amount")) }
        else listOf(Part(d.text("method"), d.optLong("amount")))
    }

    /** A move with its link and both sides named is not asked about. */
    fun settled(d: JSONObject) = !MoneyKit.isBank(d.text("kind")) && d.text("link").isNotEmpty() && d.text("counter").isNotEmpty()

    /**
     * The questions for one entry, a part at a time. [question] is what is asked now, about [part]; when it is null,
     * [result] is what to write, [accounts] and [counter] the answers.
     */
    class Run(val entry: JSONObject, private val choices: CountKit.Choices) {
        private val all = parts(entry)
        private val done = mutableListOf<String>()
        private var flow = next()
        var question: CountKit.Question? = null
            private set
        var counter: String? = null
            private set
        val accounts: List<String> get() = done
        val part: Part get() = all[minOf(done.size, all.size - 1)]

        private fun next() = CountKit.Flow(entry.text("kind"), all[done.size].method, choices, JSONObject(), "")

        fun start(): Run { if (!settled(entry)) take(flow.start()); return this }
        fun pick(index: Int): Run { take(flow.pick(index, false)); return this }
        fun result(d: JSONObject = entry): JSONObject? = if (done.isEmpty()) null else assign(d, done, counter)

        private fun take(step: CountKit.Step) {
            question = step.question
            val answer = step.answer ?: return
            done.add(answer.account)
            counter = answer.counter
            if (done.size < all.size) { flow = next(); take(flow.start()) }
        }
    }

    /**
     * A copy of [d] with the chosen accounts, one for each of [parts] ("" counts toward none); [counter] is Cash in hand when a
     * Deposit or Withdrawal moves it too. Null when no account or part changes, so nothing is written.
     */
    fun assign(d: JSONObject, accounts: List<String>, counter: String?): JSONObject? {
        val out = JSONObject(d.toString())
        if (MoneyKit.isBank(d.text("kind"))) { out.remove("counter"); if (!counter.isNullOrEmpty()) out.put("counter", counter) }
        var changed = false
        fun put(o: JSONObject, a: String) { if (a.isNotEmpty() && a != o.text("account")) { o.put("account", a); changed = true } }
        if (isSplit(d)) out.getJSONArray("splits").let { s -> accounts.forEachIndexed { i, a -> put(s.getJSONObject(i), a) } }
        else put(out, accounts.firstOrNull().orEmpty())
        return if (changed) out else null
    }
}
