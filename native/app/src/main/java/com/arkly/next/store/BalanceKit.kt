package com.arkly.next.store

import org.json.JSONObject
import java.util.Calendar

// Accounts and balances of the current app (src/js/balance.js, acctdetails.js), pure JVM (Decision 841).
// An account exists through an Opening balance entry and the names other entries link to; a balance is worked out
// each time from those entries and never stored. Not here yet: reading a balance at a past time, currencies per account.
object BalanceKit {
    const val CASH = "Cash in hand"
    val TYPES = listOf("cash", "bank", "credit", "prepaid", "loan", "finance")
    val ORDER = listOf("cash", "bank", "credit", "loan", "finance", "prepaid")
    fun typeLabel(type: String) = mapOf("cash" to "Cash", "bank" to "Bank", "credit" to "Credit card", "loan" to "Loans", "finance" to "Money lent", "prepaid" to "Prepaid")[type] ?: type

    /** Owed accounts count what is owed, so money moves them the other way. */
    fun isOwed(type: String) = type == "credit" || type == "loan"
    fun key(name: String?) = (name ?: "").trim().lowercase()

    class Account(val key: String, var name: String, var type: String) {
        var opening: Pair<Long, Long>? = null // amount, time
        var closedAt: Long? = null
        var balance = 0L
        var moves = 0
    }

    class Result(val accounts: List<Account>, val unassignedMoves: Int, val unassignedNet: Long, val closed: List<Account> = emptyList())

    internal class Effect(val account: String, val delta: Long, val at: Long, val method: String = "", val role: String = "", val open: Boolean = false)

    private fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)
    private fun JSONObject.num(k: String) = if (isNull(k)) 0L else optLong(k)
    private fun JSONObject.finite(k: String): Long? = if (isNull(k)) null else optDouble(k, Double.NaN).takeIf { it.isFinite() }?.toLong()
    private fun isBook(d: JSONObject) = d.text("kind") in listOf("opening", "adjust", "details", "limit")
    internal fun startOfDay(ms: Long) = Calendar.getInstance().apply { timeInMillis = ms; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis

    /** Every account of a list of money details: Cash in hand always, each Opening balance, and any name an entry links to. */
    fun accountsOf(items: List<JSONObject>): Map<String, Account> {
        val map = linkedMapOf<String, Account>()
        fun ensure(name: String?): Account? {
            val k = key(name)
            if (k.isEmpty()) return null
            return map.getOrPut(k) { Account(k, name!!.trim(), if (k == key(CASH)) "cash" else "bank") }
        }
        ensure(CASH)
        for (d in items) if (d.text("kind") == "opening") {
            val a = ensure(d.text("account")) ?: continue
            val prev = a.opening
            if (prev == null || d.num("at") >= prev.second) {
                a.opening = d.num("amount") to d.num("at")
                a.name = d.text("account").trim()
                a.type = d.text("acctType").takeIf { it in TYPES } ?: a.type
            }
        }
        for (d in items) {
            if (d.text("kind") == "opening") continue
            ensure(d.text("account")); ensure(d.text("counter"))
            d.optJSONArray("splits")?.let { for (i in 0 until it.length()) ensure(it.optJSONObject(i)?.text("account")) }
        }
        // Details: the latest of an account wins, of two at one time the later in the list.
        for (a in map.values) {
            items.filter { it.text("kind") == "details" && key(it.text("account")) == a.key }.sortedBy { it.num("at") }
                .forEach { a.closedAt = it.finite("closedAt") }
        }
        return map
    }

    /** The latest `details` entry of an account (of two at one time the later in the list), or null. */
    fun latestDetails(items: List<JSONObject>, name: String): JSONObject? =
        items.withIndex().filter { it.value.text("kind") == "details" && key(it.value.text("account")) == key(name) }
            .sortedWith(compareBy({ it.value.num("at") }, { it.index })).lastOrNull()?.value

    /** "Name *987": the last three digits of the account's number, the name alone without one (src/js/acctdetails.js shownName). */
    fun shownName(items: List<JSONObject>, name: String): String {
        val number = latestDetails(items, name)?.let { if (it.isNull("number")) "" else it.optString("number") }.orEmpty()
        val tail = number.filter { it in '0'..'9' }.takeLast(3)
        return if (tail.isEmpty()) name else "$name *$tail"
    }

    /** The card limit in force: from the entries of the account, a `limit` entry's `to` or a `details` entry's `limit`, the latest wins (of two at one time the later in the list); null without one
     *  (src/js/acctdetails.js detailsOf). */
    fun limitOf(items: List<JSONObject>, name: String): Long? {
        var out: Long? = null
        items.withIndex().filter { it.value.text("kind") in listOf("details", "limit") && key(it.value.text("account")) == key(name) }
            .sortedWith(compareBy({ it.value.num("at") }, { it.index })).forEach {
                val d = it.value
                val v = if (d.text("kind") == "limit") d.finite("to") else d.finite("limit")
                if (v != null) out = v
            }
        return out
    }

    /** What is left of a card's limit (src/js/acctdetails.js availableOf); [spent] is the balance owed. */
    fun availableOf(limit: Long, spent: Long) = limit - spent

    internal fun effectsOf(d: JSONObject, expected: Boolean = false): List<Effect> {
        if (isBook(d)) return emptyList()
        val splits = d.optJSONArray("splits")
        val parts: List<Triple<String, Long, String>> = if (splits != null && splits.length() > 1)
            (0 until splits.length()).map { val p = splits.getJSONObject(it); Triple(p.text("account").ifEmpty { d.text("account") }, p.num("amount"), p.text("method")) }
        else listOf(Triple(d.text("account"), d.num("amount"), d.text("method")))
        val out = mutableListOf<Effect>()
        fun push(sign: Int, at: Long, open: Boolean = false) { for ((acc, amt, method) in parts) out.add(Effect(acc, sign * amt, at, method, open = open)) }
        when (val kind = d.text("kind")) {
            "spent" -> push(-1, d.num("at"))
            "received" -> push(1, d.num("at"))
            "deposit", "withdrawal" -> {
                val sign = if (kind == "deposit") 1 else -1
                push(sign, d.num("at"))
                if (d.text("counter").isNotEmpty()) out.add(Effect(d.text("counter"), -sign * d.num("amount"), d.num("at"), role = "counter"))
            }
            "topay", "toreceive" -> { // expected: an open entry counts too, on its due day (Decision 881)
                val sign = if (kind == "toreceive") 1 else -1
                if (d.num("doneAt") != 0L) push(sign, d.num("doneAt")) else if (expected) push(sign, d.num("due"), open = true)
            }
        }
        return out
    }

    /** The balance of every account, Cash in hand first, then by name. Movements count from the day of the account's Opening balance. */
    fun balances(items: List<JSONObject>, expected: Boolean = false): Result {
        val acc = accountsOf(items)
        for (a in acc.values) a.balance = a.opening?.first ?: 0L
        var moves = 0
        var net = 0L
        for (d in items) {
            if (d.text("kind") == "adjust") { // a Balance correction moves the shown balance directly
                val a = acc[key(d.text("account"))] ?: continue
                val o = a.opening
                if (o != null && d.num("at") < startOfDay(o.second)) continue
                a.balance += if (d.text("dir") == "up") d.num("amount") else -d.num("amount")
                a.moves++
                continue
            }
            for (e in effectsOf(d, expected)) {
                val a = acc[key(e.account)]
                if (a == null) { moves++; net += e.delta; continue }
                val o = a.opening
                if (!e.open && o != null && e.at < startOfDay(o.second)) continue
                a.balance += if (isOwed(a.type)) -e.delta else e.delta
                a.moves++
            }
        }
        val cash = key(CASH)
        val list = acc.values.filter { it.key == cash || !(it.closedAt != null && it.balance == 0L) } // a closed account leaves once nothing is left on it
            .sortedWith(compareBy<Account> { it.key != cash }.thenBy(String.CASE_INSENSITIVE_ORDER) { it.name })
        val closed = acc.values.filter { it.key != cash && it.closedAt != null && it.balance == 0L }.sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.name }) // for Revive (Decision 858)
        return Result(list, moves, net, closed)
    }
}
