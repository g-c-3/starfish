package com.arkly.next.store

import org.json.JSONObject
import java.text.DecimalFormatSymbols

// The four everyday money kinds of the current app (src/js/money.js), pure JVM (Decision 835).
// Amounts are whole numbers of the smallest unit. Account kinds, splits and repeats come later.
object MoneyKit {
    const val MAX_MINOR = 10_000_000_000_000L
    val KINDS = listOf("spent" to "Spent", "received" to "Received", "topay" to "To pay", "toreceive" to "To receive")
    fun isUpcoming(kind: String) = kind == "topay" || kind == "toreceive"

    /** Null when the text is not an amount; a comma or a dot decimal, as src/js/money.js amountText. */
    fun parseAmount(input: String, dotGroups: Boolean = DecimalFormatSymbols.getInstance().groupingSeparator == '.'): Long? {
        val t = input.replace(Regex("[\\s\\u00a0\\u202f']"), "")
        val s = when {
            Regex("^\\d+(\\.\\d{1,2})?$").matches(t) -> t
            Regex("^\\d+,\\d{1,2}$").matches(t) -> t.replace(',', '.')
            Regex("^\\d{1,3}(\\.\\d{3})+,\\d{1,2}$").matches(t) -> t.replace(".", "").replace(',', '.')
            Regex("^\\d{1,3}(\\.\\d{3})+$").matches(t) && dotGroups -> t.replace(".", "")
            else -> t.replace(",", "")
        }
        if (!Regex("^\\d{1,15}(\\.\\d{1,2})?$").matches(s)) return null
        val minor = s.substringBefore('.').toLong() * 100 + s.substringAfter('.', "").padEnd(2, '0').toLong()
        return if (minor in 1..MAX_MINOR) minor else null
    }

    /** Plain digits with thousands commas and two decimals, no symbol: what labels keep. */
    fun formatPlain(minor: Long): String =
        (minor / 100).toString().replace(Regex("\\B(?=(\\d{3})+(?!\\d))"), ",") + "." + "%02d".format(minor % 100)

    fun summary(kind: String, amount: Long, person: String, category: String): String {
        val cat = if (category.isNotEmpty()) " · $category" else ""
        val amt = formatPlain(amount)
        return when (kind) {
            "topay" -> "To pay $amt${if (person.isNotEmpty()) " to $person" else ""}$cat"
            "toreceive" -> "To receive $amt${if (person.isNotEmpty()) " from $person" else ""}$cat"
            "spent" -> "Spent $amt${if (person.isNotEmpty()) " to $person" else ""}$cat"
            else -> "Received $amt${if (person.isNotEmpty()) " from $person" else ""}$cat"
        }
    }

    /** The details as the current app stores them in money_json; `due` is a time, needed for To pay and To receive. */
    fun details(kind: String, amount: Long, category: String, method: String, person: String, at: Long, due: Long?, account: String = ""): JSONObject {
        require(KINDS.any { it.first == kind } && amount in 1..MAX_MINOR)
        val d = JSONObject().put("v", 1).put("kind", kind).put("amount", amount).put("category", category.trim())
            .put("method", method.trim()).put("at", at)
        if (isUpcoming(kind)) {
            d.put("person", person.trim()).put("due", requireNotNull(due)).put("doneAt", JSONObject.NULL)
        } else {
            if (person.isNotBlank()) d.put("person", person.trim().take(60))
            if (account.isNotBlank()) d.put("account", account.trim().take(40)) // the account the money moved in or out of (Decision 841)
        }
        return d
    }

    /** An Opening balance entry names an account, its type and the amount it starts with (0 allowed); movements count from that day. */
    fun openingDetails(account: String, type: String, amount: Long, at: Long): JSONObject {
        require(account.isNotBlank() && type in BalanceKit.TYPES && amount in 0..MAX_MINOR)
        return JSONObject().put("v", 1).put("kind", "opening").put("amount", amount).put("account", account.trim().take(40))
            .put("acctType", type).put("category", "").put("method", "").put("at", at)
    }

    fun openingSummary(amount: Long, account: String) = "Opening balance ${formatPlain(amount)}${if (account.isNotBlank()) " · ${account.trim().take(40)}" else ""}"
}
