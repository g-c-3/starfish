package com.arkly.next.store

import org.json.JSONObject
import java.text.DecimalFormatSymbols
import java.util.Calendar

// The four everyday money kinds of the current app (src/js/money.js), pure JVM (Decision 835).
// Amounts are whole numbers of the smallest unit. Account kinds, splits and repeats come later.
object MoneyKit {
    const val MAX_MINOR = 10_000_000_000_000L
    val KINDS = listOf("spent" to "Spent", "received" to "Received", "topay" to "To pay", "toreceive" to "To receive")
    val BANK = listOf("deposit" to "Deposit", "withdrawal" to "Withdrawal")
    val ALL = KINDS + BANK
    val VIA = listOf("atm" to "ATM", "challan" to "Challan", "draft" to "Demand Draft", "cheque" to "Cheque")
    val ADJUST_REASONS = listOf("starting" to "Starting amount", "missed" to "Entries I missed", "wrong" to "Wrong amount entered", "fee" to "Bank charge or fee",
        "interest" to "Interest or cashback", "cash" to "Cash found or lost", "reconciled" to "Matched to my statement", "other" to "Other")
    fun isBank(kind: String) = kind == "deposit" || kind == "withdrawal"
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

    fun summary(kind: String, amount: Long, person: String, category: String, via: String = "", link: String = ""): String {
        val cat = if (category.isNotEmpty()) " · $category" else ""
        val amt = formatPlain(amount)
        if (isBank(kind)) { // `Deposit 100.00 via ATM · Ann · Rent`
            val v = VIA.firstOrNull { it.first == via }?.let { " via ${it.second}" }.orEmpty()
            return "${link.trim().take(20).ifEmpty { BANK.first { it.first == kind }.second }} $amt$v${if (person.isNotEmpty()) " · $person" else ""}$cat"
        }
        return when (kind) {
            "topay" -> "To pay $amt${if (person.isNotEmpty()) " to $person" else ""}$cat"
            "toreceive" -> "To receive $amt${if (person.isNotEmpty()) " from $person" else ""}$cat"
            "spent" -> "Spent $amt${if (person.isNotEmpty()) " to $person" else ""}$cat"
            else -> "Received $amt${if (person.isNotEmpty()) " from $person" else ""}$cat"
        }
    }

    /** The details as the current app stores them in money_json; `due` is a time, needed for To pay and To receive. */
    fun details(kind: String, amount: Long, category: String, method: String, person: String, at: Long, due: Long?, account: String = "", repeat: String? = null, via: String = "", counter: String = "", until: Long? = null, notify: Boolean = true, link: String = ""): JSONObject {
        require(ALL.any { it.first == kind } && amount in 1..MAX_MINOR)
        val d = JSONObject().put("v", 1).put("kind", kind).put("amount", amount).put("category", category.trim())
            .put("method", method.trim()).put("at", at)
        if (isUpcoming(kind)) {
            d.put("person", person.trim()).put("due", requireNotNull(due)).put("doneAt", JSONObject.NULL)
            if (repeat != null && REPEATS.any { it.first == repeat }) { // a series is one open entry whose due is the next one (Decision 842)
                d.put("repeat", repeat)
                if (MONTH_STEP.containsKey(repeat)) d.put("day", Calendar.getInstance().apply { timeInMillis = due }.get(Calendar.DAY_OF_MONTH))
                if (until != null) { // the last day a series may fall on, never before the due day (src/js/money.js normalize)
                    require(startOfDay(until) >= startOfDay(due))
                    d.put("until", startOfDay(until))
                }
            }
            if (!notify) d.put("notify", false) // on by default; only an off switch is stored
            if (account.isNotBlank()) d.put("account", account.trim().take(40)) // where it is expected to move (Decision 881)
        } else {
            if (person.isNotBlank()) d.put("person", person.trim().take(60))
            if (account.isNotBlank()) d.put("account", account.trim().take(40)) // the account the money moved in or out of (Decision 841)
            if (isBank(kind)) { // Deposit and Withdrawal: how, and the other side, usually Cash in hand (Decision 843)
                d.put("via", if (VIA.any { it.first == via }) via else "")
                if (counter.isNotBlank()) d.put("counter", counter.trim().take(40))
                if (link.isNotBlank() && counter.isNotBlank()) d.put("link", link.trim().take(20)) // a link needs its other side (src/js/money.js normalize)
            }
        }
        return d
    }

    /** An Opening balance entry names an account, its type and the amount it starts with (0 allowed); movements count from that day. */
    fun openingDetails(account: String, type: String, amount: Long, at: Long, party: String = "", total: Long? = null, purpose: String = "", cur: String? = null): JSONObject {
        require(account.isNotBlank() && type in BalanceKit.TYPES && amount in 0..MAX_MINOR)
        val d = JSONObject().put("v", 1).put("kind", "opening").put("amount", amount).put("account", account.trim().take(40)).put("acctType", type)
        if (purpose.isNotBlank()) d.put("purpose", purpose.trim().take(80)) // a loan has a lender, Money lent a purpose, either a total (src/js/money.js normalize, Decision 861)
        if (party.isNotBlank()) d.put("party", party.trim().take(40))
        if (total != null && total > 0 && total <= MAX_MINOR) d.put("total", total)
        if (cur != null) d.put("cur", CurrencyKit.cleanSymbol(cur)) // only an account not in the default currency (Decision 774)
        return d.put("category", "").put("method", "").put("at", at)
    }

    /** A `details` entry for an account: its number, notes and loan name carried over from [latest], closed from [closedAt] or open again when null
     *  (src/js/money.js normalize, Decisions 724, 727, 728). */
    fun accountDetails(account: String, latest: JSONObject?, closedAt: Long?, at: Long, cur: String? = null): JSONObject {
        require(account.isNotBlank())
        fun t(k: String, n: Int) = if (latest == null || latest.isNull(k)) "" else latest.optString(k).trim().take(n)
        val d = JSONObject().put("v", 1).put("kind", "details").put("amount", 0).put("account", account.trim().take(40))
            .put("number", t("number", 40)).put("notes", t("notes", 200)).put("loanName", t("loanName", 40))
        if (closedAt != null && closedAt > 0) d.put("closedAt", closedAt)
        if (cur != null) d.put("cur", CurrencyKit.cleanSymbol(cur))
        return d.put("category", "").put("method", "").put("at", at)
    }

    fun accountDetailsSummary() = "Account details 0.00"

    /** Why a card's limit changes (src/js/money.js LIMIT_REASONS, Decision 726). */
    val LIMIT_REASONS = listOf("increased" to "Limit increased", "decreased" to "Limit decreased", "correction" to "Correction")

    /** A card's limit from [at] on: [to], and for a change the limit before it ([from]) and why ([reason]); the first limit has neither (src/js/money.js normalize, Decision 726). */
    fun limitDetails(account: String, to: Long, from: Long?, reason: String?, at: Long, cur: String? = null): JSONObject {
        require(account.isNotBlank() && to in 1..MAX_MINOR)
        require(from == null || LIMIT_REASONS.any { it.first == reason })
        val d = JSONObject().put("v", 1).put("kind", "limit").put("amount", to).put("to", to)
        if (from != null) d.put("from", from).put("reason", reason)
        if (cur != null) d.put("cur", CurrencyKit.cleanSymbol(cur))
        return d.put("account", account.trim().take(40)).put("category", "").put("method", "").put("at", at)
    }

    fun limitSummary(to: Long) = "Credit limit ${formatPlain(to)}"

    /** A Balance correction moves an account's shown balance by `amount` up or down, for a reason and with a note; `from` and `to` are kept for the record. */
    fun adjustDetails(account: String, up: Boolean, amount: Long, reason: String, note: String, at: Long, from: Long?, to: Long?, cur: String? = null): JSONObject {
        require(account.isNotBlank() && amount in 1..MAX_MINOR && ADJUST_REASONS.any { it.first == reason } && note.isNotBlank())
        val d = JSONObject().put("v", 1).put("kind", "adjust").put("amount", amount).put("account", account.trim().take(40)).put("dir", if (up) "up" else "down")
            .put("reason", reason).put("note", note.trim().take(200)).put("category", "").put("method", "").put("at", at)
        if (from != null && to != null) d.put("from", from).put("to", to)
        if (cur != null) d.put("cur", CurrencyKit.cleanSymbol(cur))
        return d
    }

    fun adjustSummary(up: Boolean, amount: Long, account: String) = "Correction ${if (up) "+" else "-"}${formatPlain(amount)}${if (account.isNotBlank()) " · ${account.trim().take(40)}" else ""}"

    fun openingSummary(amount: Long, account: String) = "Opening balance ${formatPlain(amount)}${if (account.isNotBlank()) " · ${account.trim().take(40)}" else ""}"

    /** Links turn a Spent or Received into a move between two accounts (src/js/moneyui.js LINKS, Decision 755): each name with the account types the other side may be. */
    val LINKS = mapOf(
        "spent" to listOf("Deposit" to listOf("bank"), "Repayment" to listOf("loan"), "Transfer" to listOf("bank", "finance"), "Top-up" to listOf("prepaid"), "Bill Payment" to listOf("credit")),
        "received" to listOf("Withdrawal" to listOf("bank"), "Loan" to listOf("loan"), "Repayment" to listOf("finance"), "Cash advance" to listOf("credit"), "Transfer" to listOf("bank")))

    /** The kind, account and counter a linked Spent or Received is stored with: Deposit (Spent) or Withdrawal (Received) on the linked account, the chosen account as its other side;
     *  [types] maps an account name to its type. Null when the link is unknown, an account is missing, both are the same, or the linked account is not of a type the link takes. */
    fun linkedParts(kind: String, link: String, main: String, other: String, types: Map<String, String>): Triple<String, String, String>? {
        val ok = LINKS[kind]?.firstOrNull { it.first == link }?.second ?: return null
        if (main.isBlank() || other.isBlank() || main.trim().lowercase() == other.trim().lowercase() || types[other] !in ok) return null
        return Triple(if (kind == "spent") "deposit" else "withdrawal", other.trim(), main.trim())
    }

    // Upcoming entries: status, repeats and marking done, as src/js/money.js (Decision 842).
    val REPEATS = listOf("daily" to "Daily", "weekly" to "Weekly", "monthly" to "Monthly", "quarterly" to "Quarterly", "yearly" to "Yearly")
    private val MONTH_STEP = mapOf("monthly" to 1, "quarterly" to 3, "yearly" to 12)

    private fun JSONObject.num(k: String) = if (isNull(k)) 0L else optLong(k)
    private fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)
    private fun startOfDay(ms: Long) = Calendar.getInstance().apply { timeInMillis = ms; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis

    /** Upcoming money not yet paid or received, earliest due first, none due last (src/js/moneysettings.js openUpcoming). */
    fun openUpcoming(entries: List<JSONObject>): List<JSONObject> =
        entries.filter { isUpcoming(it.text("kind")) && it.num("doneAt") == 0L }.sortedBy { it.num("due").takeIf { due -> due != 0L } ?: Long.MAX_VALUE }

    /** How many of [openUpcoming] fall due from today to seven days ahead; overdue ones are not among them (Decision 894). */
    fun dueSoon(entries: List<JSONObject>, now: Long): Int {
        val today = startOfDay(now)
        val last = java.util.Calendar.getInstance().apply { timeInMillis = today; add(java.util.Calendar.DAY_OF_YEAR, 7) }.timeInMillis
        return openUpcoming(entries).count { startOfDay(it.num("due")) in today..last }
    }

    /** [openUpcoming] by the month of the due day, in order; the key is that month's first day, null for no date (Decision 894). */
    fun byMonth(entries: List<JSONObject>): List<Pair<Long?, List<JSONObject>>> =
        openUpcoming(entries).groupBy { d ->
            val due = d.num("due")
            if (due == 0L) null else java.util.Calendar.getInstance().apply { timeInMillis = startOfDay(due); set(java.util.Calendar.DAY_OF_MONTH, 1) }.timeInMillis
        }.toList()

    /** Open, overdue (the due day is before today) or done; null for any other kind. */
    fun status(d: JSONObject, now: Long): String? =
        if (!isUpcoming(d.text("kind"))) null else if (d.num("doneAt") != 0L) "done" else if (d.num("due") != 0L && d.num("due") < startOfDay(now)) "overdue" else "open"

    /** The due day `steps` occurrences after `due` (local midnight): daily adds a day, weekly keeps the weekday, the others keep `day`, clamped to a short month. Null for no repeat. */
    fun dueAfter(due: Long, repeat: String, steps: Int, day: Int): Long? {
        val x = Calendar.getInstance().apply { timeInMillis = due }
        if (repeat == "daily" || repeat == "weekly") { x.add(Calendar.DAY_OF_MONTH, (if (repeat == "daily") 1 else 7) * steps); return x.timeInMillis }
        val step = MONTH_STEP[repeat] ?: return null
        val first = Calendar.getInstance().apply { clear(); set(x.get(Calendar.YEAR), x.get(Calendar.MONTH) + step * steps, 1) }
        val last = first.getActualMaximum(Calendar.DAY_OF_MONTH)
        return Calendar.getInstance().apply { clear(); set(first.get(Calendar.YEAR), first.get(Calendar.MONTH), minOf(day, last)) }.timeInMillis
    }

    /** The next due day of a repeating entry; null when it does not repeat or its end day has passed. */
    fun nextDue(d: JSONObject): Long? {
        if (!isUpcoming(d.text("kind")) || REPEATS.none { it.first == d.text("repeat") }) return null
        val from = if (d.num("slot") != 0L) d.num("slot") else d.num("due")
        val day = if (d.isNull("day")) Calendar.getInstance().apply { timeInMillis = from }.get(Calendar.DAY_OF_MONTH) else d.optInt("day") // without `day`, the day of the one counted from
        val n = dueAfter(from, d.text("repeat"), 1, day) ?: return null
        return if (d.num("until") != 0L && n > d.num("until")) null else n
    }

    /** `paid` is the entry to keep as done (a one-off copy of this time when the entry repeats); `next` the one that stays open with the next day, or null. */
    class Paid(val paid: JSONObject, val next: JSONObject?, val inPlace: Boolean)

    fun markPaid(d: JSONObject, now: Long): Paid? {
        if (!isUpcoming(d.text("kind"))) return null
        val next = nextDue(d)
        val repeats = REPEATS.any { it.first == d.text("repeat") }
        if (!repeats || next == null) return Paid(JSONObject(d.toString()).put("doneAt", now), null, true)
        val one = JSONObject(d.toString()).apply { remove("repeat"); remove("day"); remove("until"); remove("slot"); put("doneAt", now) }
        val open = JSONObject(d.toString()).apply { remove("slot"); put("due", next); put("doneAt", JSONObject.NULL) }
        return Paid(one, open, false)
    }

    // What the form owns when an entry is edited; any other key the entry carries (a currency, a link) is kept as it is.
    private val FORM_KEYS = listOf("kind", "amount", "category", "method", "person", "due", "day", "until", "repeat", "slot", "notify", "account", "via", "counter", "doneAt", "link")

    /** An entry's details after the form changed them (Decision 854). `at` stays; a done entry stays done; an unchanged due day and repeat keep
     *  their `day` and `slot`, so a Reschedule and a day 31 are not lost. Throws as [details] does. */
    fun edit(old: JSONObject, kind: String, amount: Long, category: String, method: String, person: String, due: Long?, account: String, repeat: String?, via: String, counter: String, until: Long?, notify: Boolean, link: String = ""): JSONObject {
        val fresh = details(kind, amount, category, method, person, if (old.isNull("at")) System.currentTimeMillis() else old.getLong("at"), due, account, repeat, via, counter, until, notify, link)
        val out = JSONObject(old.toString())
        FORM_KEYS.forEach { out.remove(it) }
        val names = fresh.names()
        for (i in 0 until (names?.length() ?: 0)) { val k = names!!.getString(i); out.put(k, fresh.get(k)) }
        val wasUpcoming = isUpcoming(old.text("kind"))
        if (wasUpcoming && isUpcoming(kind) && old.optLong("doneAt") != 0L && !old.isNull("doneAt")) out.put("doneAt", old.getLong("doneAt"))
        val same = wasUpcoming && isUpcoming(kind) && due != null && !old.isNull("due") && startOfDay(due) == startOfDay(old.getLong("due")) && old.text("repeat") == (repeat ?: "")
        if (same && out.has("repeat")) {
            if (!old.isNull("day")) out.put("day", old.get("day"))
            if (!old.isNull("slot")) out.put("slot", old.get("slot"))
        }
        return out
    }

    /** A done entry is history (Decision 856): the form changes what was paid, never the schedule. Its due day, repeat, end day, `day`, `slot` and notify stay as stored;
     *  moved to a kind that is not Upcoming (Spent, say), it becomes a plain entry. */
    fun editDone(old: JSONObject, kind: String, amount: Long, category: String, method: String, person: String, account: String, via: String, counter: String, link: String = ""): JSONObject {
        val up = isUpcoming(kind)
        val rep = old.text("repeat").ifEmpty { null }
        val until = if (!old.isNull("until") && old.optLong("until") != 0L) old.getLong("until") else null
        return edit(old, kind, amount, category, method, person, if (up && !old.isNull("due")) old.getLong("due") else null, account, if (up) rep else null, via, counter, if (up) until else null, old.opt("notify") != false, link)
    }

    /** An open Upcoming entry moved to another day (Decision 735): that time only, a series keeps counting from the day it had. Null when it cannot move. */
    fun reschedule(d: JSONObject, day: Long): JSONObject? {
        if (!isUpcoming(d.text("kind")) || (!d.isNull("doneAt") && d.optLong("doneAt") != 0L) || day <= 0L) return null
        val moved = JSONObject(d.toString()).put("due", startOfDay(day))
        if (REPEATS.any { it.first == d.text("repeat") }) moved.put("slot", if (!d.isNull("slot") && d.optLong("slot") != 0L) d.getLong("slot") else d.getLong("due")) else moved.remove("slot")
        if (!moved.isNull("slot") && startOfDay(moved.getLong("slot")) == startOfDay(moved.getLong("due"))) moved.remove("slot") // as src/js/money.js normalize
        if (!moved.isNull("until") && moved.optLong("until") != 0L && startOfDay(moved.getLong("until")) < startOfDay(moved.getLong("due"))) return null // the end day is before it
        return moved
    }

    /** An Upcoming entry marked done now, or open again. */
    fun setDone(d: JSONObject, done: Boolean, now: Long): JSONObject? =
        if (!isUpcoming(d.text("kind"))) null else JSONObject(d.toString()).put("doneAt", if (done) now else JSONObject.NULL)
}
