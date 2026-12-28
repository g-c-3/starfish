package com.arkly.next.store

import com.arkly.next.Item
import com.arkly.next.backup.BackupReader
import com.arkly.next.backup.BackupSink
import org.json.JSONObject
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.text.DateFormat
import java.util.Date
import java.util.UUID

// Adds a backup to the Shelf (append only, Decision 828): an id already there is left as it is, Vault entries are left out,
// and everything is added or nothing is.
fun importBackup(store: Store, open: () -> InputStream, passkey: String): String {
    val made = mutableListOf<String>()
    var added = 0
    var present = 0
    var vault = 0
    // A storage failure must not be reported as a damaged backup: the reader passes IOException through.
    fun <T> storing(work: () -> T): T = try { work() } catch (e: Exception) { throw IOException("store", e) }
    store.alone { try {
        store.transaction {
            BackupReader.read(open, passkey, object : BackupSink {
                var take = false
                var file: String? = null

                override fun entry(entry: JSONObject, hasFile: Boolean): OutputStream? = storing {
                    file = null
                    take = false
                    when {
                        entry.optInt("is_private") == 1 || entry.optString("_category") == "private_vault" -> vault++
                        // One that is only in the bin does not count: the backup's comes in under a new id (Decision 112).
                        store.get(entry.getString("id"))?.isNull("deleted_at") == true -> present++
                        else -> take = true
                    }
                    if (!take || !hasFile) return@storing null
                    val name = UUID.randomUUID().toString().replace("-", "")
                    made.add(name)
                    file = name
                    store.openFile(name)
                }

                override fun entryDone(entry: JSONObject) {
                    if (!take) return
                    storing {
                        file?.let { store.keepFile(it); entry.put("shelf_file", it) }
                        if (store.has(entry.getString("id"))) entry.put("id", UUID.randomUUID().toString())
                        store.put(entry.getString("id"), entry)
                        added++
                    }
                }
            })
        }
    } catch (e: Throwable) {
        made.forEach(store::deleteFile)
        throw e
    } }
    return "Added: $added\nAlready here: $present\nVault entries left out: $vault"
}

/** A captured note, with the current app's fields (src/js/db.js). The label is the first line. */
fun saveNote(store: Store, text: String): String {
    val id = UUID.randomUUID().toString()
    val now = System.currentTimeMillis()
    val entry = JSONObject().put("id", id).put("type", "note").put("_category", "notes")
        .put("label", text.lineSequence().first().take(60)).put("body_text", text)
        .put("is_private", 0).put("replied", 1).put("created_at", now).put("updated_at", now)
    store.put(id, entry)
    return id
}

// org.json reads an explicit null as the text "null".
private fun JSONObject.text(key: String) = if (isNull(key)) "" else optString(key)

private val Kind = mapOf("note" to "Notes", "voice" to "Voice", "money" to "Money", "expense" to "Money", "reminder" to "Reminders", "location" to "Locations")

/** Oldest first. A note's style line (src/js/notestyle.js) is cut off for display; the stored text keeps it. */
fun loadItems(store: Store, fallback: String = CurrencyKit.DEFAULT_SYMBOL): List<Item> {
    val rows = mutableListOf<JSONObject>()
    val now = System.currentTimeMillis()
    store.each { id, entry -> if (entry.isNull("deleted_at")) rows.add(entry.put("id", id)) }
    val money = rows.filter { it.text("type") == "money" }.mapNotNull { e -> runCatching { JSONObject(e.text("money_json")) }.getOrNull()?.let { e.getString("id") to it } }.toMap()
    val currencies = CurrencyKit.accountCurrencies(money.values.toList())
    // An account's `details` records are bookkeeping, not transactions: stored, not listed (Decision 876).
    return rows.filter { money[it.getString("id")]?.text("kind") != "details" }.sortedBy { it.optLong("created_at") }.mapIndexed { i, e ->
        val body = e.text("body_text").substringBeforeLast("\n\u2063\u2063\u2063")
        val kind = Kind[e.text("type")] ?: "Files"
        val detail = listOf(
            body,
            e.text("description"),
            e.text("amount"),
            if (e.isNull("fire_at")) "" else DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(e.optLong("fire_at"))),
            reminderLine(e),
            geo(e)?.let { GeoKit.degrees(it.first, it.second) }.orEmpty(),
        ).filter { it.isNotBlank() }.joinToString("\n")
        val title = e.text("label").ifBlank { body.lineSequence().firstOrNull().orEmpty() }.ifBlank { kind }
        var shown = title
        var more = detail
        money[e.getString("id")]?.let { d ->
            val symbol = CurrencyKit.currencyOf(d, currencies, fallback)
            val amount = MoneyKit.formatPlain(d.optLong("amount"))
            shown = CurrencyKit.rowTitle(title, amount, symbol) ?: title.also { more = listOf(CurrencyKit.withSymbol(amount, symbol), detail).filter { it.isNotBlank() }.joinToString("\n") }
        }
        Item(i, kind, shown, more, e.getString("id"), geo(e), dueOf(e, now), title, remOf(e), if (kind == "Notes") NoteStyleKit.preview(e.text("body_text")) else null, SearchKit.text(e.text("label"), e.text("body_text"), e.text("description")), e.optLong("updated_at").takeIf { it > 0 } ?: e.optLong("created_at"))
    }
}

private fun remOf(e: JSONObject): ReminderTabKit.Rem? {
    if (e.text("type") != "reminder") return null
    fun time(key: String) = if (e.isNull(key)) 0L else e.optLong(key)
    val log = e.optJSONArray("reminder_log")
    return ReminderTabKit.Rem(time("fire_at"), e.text("repeat_rule").ifEmpty { null }, time("completed_at"), time("snoozed_until"),
        time("updated_at").takeIf { it > 0 } ?: time("created_at"),
        (0 until (log?.length() ?: 0)).mapNotNull { log?.optJSONObject(it) }.map { it.optLong("due_at") to it.optLong("closed_at") })
}

/** When an entry needs attention: an unfinished reminder's next time (snooze counted), an open To pay or To receive's due day; 0 for any other. */
private fun dueOf(e: JSONObject, now: Long): Long = when (e.text("type")) {
    "reminder" -> if (!e.isNull("completed_at") || e.isNull("fire_at")) 0L else {
        val snoozed = if (e.isNull("snoozed_until")) 0L else e.optLong("snoozed_until")
        if (snoozed > now) snoozed else RepeatKit.nextDue(e.optLong("fire_at"), e.text("repeat_rule").ifEmpty { null }, now)
    }
    "money" -> runCatching { JSONObject(e.text("money_json")) }.getOrNull()?.let { d ->
        if (MoneyKit.status(d, now).let { it == "open" || it == "overdue" } && !d.isNull("due")) d.optLong("due") else 0L
    } ?: 0L
    else -> 0L
}

/** What a reminder is doing, as the current app's row shows it (src/js/app.js): repeat, done, snoozed. */
private fun reminderLine(e: JSONObject): String {
    if (e.text("type") != "reminder") return ""
    val fmt = { t: Long -> DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(t)) }
    val rule = e.text("repeat_rule").ifEmpty { null }
    val snoozed = if (e.isNull("snoozed_until")) 0L else e.optLong("snoozed_until")
    return listOf(
        if (rule == null) "" else RepeatKit.label(rule) + " · next " + fmt(RepeatKit.nextDue(e.optLong("fire_at"), rule, System.currentTimeMillis())),
        if (!e.isNull("completed_at")) "Done " + fmt(e.optLong("completed_at")) else if (snoozed > System.currentTimeMillis()) "Snoozed until " + fmt(snoozed) else "",
    ).filter { it.isNotEmpty() }.joinToString("\n")
}

/** A location's coordinates; null for any other entry or one without them. */
private fun geo(e: JSONObject): Pair<Double, Double>? =
    if (e.text("type") == "location" && !e.isNull("latitude") && !e.isNull("longitude")) e.optDouble("latitude") to e.optDouble("longitude") else null
