package com.arkly.next.store

import org.json.JSONObject
import java.util.Locale

// The text one entry is shared as, as the current app words it (src/js/fileactions.js, shareEntry; native, 965). Pure JVM.
object ShareKit {
    /** Null for an entry shared as its file. [day] and [time] write a date and a date with its time. */
    fun text(e: JSONObject, day: (Long) -> String, time: (Long) -> String, now: Long): String? {
        val type = e.str("type")
        val label = e.str("label")
        val note = e.str("description")
        fun noted(s: String) = if (note.isEmpty()) s else "$s\nNote: $note"
        return when {
            type == "location" && !e.isNull("latitude") && !e.isNull("longitude") ->
                noted("$label\nhttps://www.google.com/maps?q=" + String.format(Locale.US, "%.6f,%.6f", e.optDouble("latitude"), e.optDouble("longitude")))
            type == "reminder" -> noted(listOf(
                label, "Remind at: ${time(e.optLong("fire_at"))}", "Repeat: ${RepeatKit.label(e.str("repeat_rule").ifEmpty { null })}",
                if (e.optLong("completed_at") != 0L) "Done: ${time(e.optLong("completed_at"))}" else "Status: not done",
            ).joinToString("\n"))
            type == "money" || type == "expense" -> money(e)?.let { noted(moneyText(it, day, time, now)) } ?: label
            e.str("shelf_file").isNotEmpty() -> null
            else -> e.str("body_text").substringBefore(STYLE_MARK).ifEmpty { label }
        }
    }

    private fun money(e: JSONObject): JSONObject? {
        if (e.str("type") == "money") return runCatching { JSONObject(e.str("money_json")) }.getOrNull()
        val amount = e.optDouble("amount") // a row from before money entries (Decision 131) counts as Spent
        if (!(amount > 0)) return null
        return JSONObject().put("kind", "spent").put("amount", Math.round(amount * 100)).put("at", e.optLong("created_at"))
            .put("category", e.str("expense_category").takeIf { it != "uncategorized" }.orEmpty())
    }

    private fun summary(d: JSONObject): String {
        val kind = d.str("kind")
        val amount = d.optLong("amount")
        val amt = MoneyKit.formatPlain(amount)
        val account = d.str("account").let { if (it.isEmpty()) "" else " · $it" }
        val cat = d.str("category").let { if (it.isEmpty()) "" else " · $it" }
        return when (kind) {
            "opening" -> "Opening balance $amt$account"
            "adjust" -> "Correction ${if (d.str("dir") == "down") "-" else "+"}$amt$account"
            "limit" -> "Credit limit $amt$cat"
            "details" -> "Account details $amt$cat"
            else -> MoneyKit.summary(kind, amount, d.str("person"), d.str("category"), d.str("via"), d.str("link"))
        }
    }

    private fun moneyText(d: JSONObject, day: (Long) -> String, time: (Long) -> String, now: Long): String {
        val lines = mutableListOf(summary(d), "Date: ${time(d.optLong("at"))}")
        if (d.str("method").isNotEmpty()) {
            val splits = d.optJSONArray("splits")
            val method = if (splits != null && splits.length() > 1)
                (0 until splits.length()).joinToString(" + ") { val p = splits.getJSONObject(it); "${p.str("method")} ${MoneyKit.formatPlain(p.optLong("amount"))}" }
            else d.str("method")
            lines.add("Payment method: $method")
        }
        val account = d.str("account")
        if (account.isNotEmpty()) lines.add("Account: " + d.str("counter").let { if (it.isEmpty()) account else "$account + $it" })
        MoneyKit.VIA.firstOrNull { it.first == d.str("via") }?.let { lines.add("Via: ${it.second}") }
        MoneyKit.status(d, now)?.let {
            lines.add("Due: ${day(d.optLong("due"))}")
            lines.add("Status: ${it.replaceFirstChar(Char::uppercase)}")
        }
        return lines.joinToString("\n")
    }

    // org.json reads an explicit null as the text "null".
    private fun JSONObject.str(key: String) = if (isNull(key)) "" else optString(key)
}
