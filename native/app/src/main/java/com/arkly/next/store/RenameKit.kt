package com.arkly.next.store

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
