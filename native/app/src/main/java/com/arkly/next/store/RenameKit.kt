package com.arkly.next.store

import java.util.Calendar
import org.json.JSONObject

// A new name for an account, written to every entry that names it (src/js/balance.js renameAccountIn, Decision 897), pure JVM.
object RenameKit {
    /** A copy of [d] naming [to] wherever it named the account of [fromKey]; null when it does not name it. */
    fun renameIn(d: JSONObject, fromKey: String, to: String): JSONObject? {
        fun hit(o: JSONObject, k: String) = !o.isNull(k) && o.optString(k).isNotEmpty() && BalanceKit.key(o.optString(k)) == fromKey
        val out = JSONObject(d.toString())
        var changed = false
        for (k in listOf("account", "counter")) if (hit(out, k)) { out.put(k, to); changed = true }
        val parts = out.optJSONArray("splits")
        if (parts != null) for (i in 0 until parts.length()) {
            val part = parts.optJSONObject(i) ?: continue
            if (hit(part, "account")) { part.put("account", to); changed = true }
        }
        return if (changed) out else null
    }

    /** What Edit account can change of the Opening balance. [days] moves its day; the time of day stays. */
    class Opening(val amount: Long, val days: Int, val party: String, val total: Long?, val purpose: String)

    fun movedDay(at: Long, days: Int): Long = if (days == 0) at else Calendar.getInstance().apply { timeInMillis = at; add(Calendar.DAY_OF_YEAR, days) }.timeInMillis

    /** The Opening balance in force rewritten under [name], keeping its type and currency (src/js/app.js editAccountFlow, Decision 744). */
    fun openingAfter(old: JSONObject, name: String, change: Opening): JSONObject {
        val type = old.optString("acctType").takeIf { it in BalanceKit.TYPES } ?: "bank"
        return MoneyKit.openingDetails(name, type, change.amount, movedDay(old.optLong("at"), change.days),
            if (type == "loan") change.party else "", if (type == "loan" || type == "finance") change.total else null,
            if (type == "finance") change.purpose else "", if (old.isNull("cur")) null else old.optString("cur").ifEmpty { null })
    }

    /** True when [change] says anything [old] does not. */
    fun differs(old: JSONObject, change: Opening): Boolean {
        fun text(k: String) = if (old.isNull(k)) "" else old.optString(k)
        return change.amount != old.optLong("amount") || change.days != 0 || change.party.trim() != text("party") ||
            (change.total ?: 0L) != old.optLong("total") || change.purpose.trim() != text("purpose")
    }

    /** The Opening balance in force among [items]: the latest, of two at one time the later in the list; null without one. */
    fun openingOf(items: List<JSONObject>, name: String): JSONObject? =
        items.withIndex().filter { it.value.optString("kind") == "opening" && BalanceKit.key(it.value.optString("account")) == BalanceKit.key(name) }
            .sortedWith(compareBy({ it.value.optLong("at") }, { it.index })).lastOrNull()?.value

    /** An automatic label that names the account follows the new name; a label the person gave stays. */
    fun labelAfter(label: String, before: JSONObject, after: JSONObject): String {
        fun summary(d: JSONObject): String? = when (d.optString("kind")) {
            "opening" -> MoneyKit.openingSummary(d.optLong("amount"), d.optString("account"))
            "adjust" -> MoneyKit.adjustSummary(d.optString("dir") != "down", d.optLong("amount"), d.optString("account"))
            else -> null
        }
        return if (label == summary(before)) summary(after) ?: label else label
    }
}
