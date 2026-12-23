package com.arkly.next.store

import org.json.JSONObject
import java.util.UUID

/** The details of every money entry that is not in the bin, as the balance rules read them (Decision 841). Entries that do not parse are left out. */
fun moneyDetails(store: Store, notes: Boolean = false, ids: Boolean = false): List<JSONObject> {
    val out = mutableListOf<JSONObject>()
    store.each { id, e ->
        if (e.optString("type") == "money" && e.isNull("deleted_at") && !e.isNull("money_json")) {
            runCatching { JSONObject(e.optString("money_json")) }.getOrNull()?.let {
                if (notes && !e.isNull("description")) it.put("_note", e.optString("description")) // for the Statement's PDF only; never stored
                if (ids) { it.put("_id", id); it.put("_label", if (e.isNull("label")) "" else e.optString("label")) } // for the Upcoming list; never stored
                out.add(it)
            }
        }
    }
    return out
}

/** An account moves to another currency (Decisions 775, 872): its entries and its new `details` entry are written together or not at all. Amounts are never converted. */
fun changeAccountCurrency(store: Store, account: String, to: String, keep: Boolean, fallback: String = CurrencyKit.DEFAULT_SYMBOL): Unit = store.alone {
    store.transaction {
        val items = moneyDetails(store)
        val from = CurrencyKit.symbolOf(items, account, fallback)
        if (to != from) {
            val moved = mutableListOf<Pair<String, JSONObject>>()
            store.each { id, e ->
                if (e.optString("type") == "money" && e.isNull("deleted_at") && !e.isNull("money_json")) {
                    val d = runCatching { JSONObject(e.optString("money_json")) }.getOrNull()
                    if (d != null) CurrencyKit.relabel(d, BalanceKit.key(account), from, to, keep, fallback)?.let { moved.add(id to it) }
                }
            }
            moved.forEach { (id, d) -> store.change(id) { it.put("money_json", d.toString()) } } // labels carry no symbol
            val latest = BalanceKit.latestDetails(items, account)
            val at = System.currentTimeMillis()
            val id = UUID.randomUUID().toString()
            // The default symbol is written too: an older `details` entry's currency would otherwise hold.
            val d = MoneyKit.accountDetails(account, latest, latest?.optLong("closedAt"), at, to)
            store.put(id, JSONObject().put("id", id).put("type", "money").put("_category", "money")
                .put("label", MoneyKit.accountDetailsSummary()).put("money_json", d.toString())
                .put("is_private", 0).put("created_at", at).put("updated_at", at))
        }
    }
}
