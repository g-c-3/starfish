package com.arkly.next.store

import org.json.JSONObject

/** The details of every money entry that is not in the bin, as the balance rules read them (Decision 841). Entries that do not parse are left out. */
fun moneyDetails(store: Store): List<JSONObject> {
    val out = mutableListOf<JSONObject>()
    store.each { _, e ->
        if (e.optString("type") == "money" && e.isNull("deleted_at") && !e.isNull("money_json")) {
            runCatching { JSONObject(e.optString("money_json")) }.getOrNull()?.let { out.add(it) }
        }
    }
    return out
}
