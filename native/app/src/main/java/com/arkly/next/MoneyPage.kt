package com.arkly.next

import androidx.compose.ui.text.input.KeyboardCapitalization
import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.CurrencyKit
import com.arkly.next.store.changeAccountCurrency
import com.arkly.next.store.MoneyKit
import com.arkly.next.store.moneyDetails
import com.arkly.next.store.Store
import com.arkly.next.store.change
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.DateFormat
import java.util.Calendar
import java.util.UUID

private fun day(offset: Int) = Calendar.getInstance().apply {
    add(Calendar.DAY_OF_YEAR, offset); set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
}.timeInMillis

@Composable
fun MoneyPage(store: Store, done: () -> Unit, editId: String? = null) { // editId: the entry being changed (Decision 854)
    val scope = rememberCoroutineScope()
    val app = LocalContext.current.applicationContext
    var kind by rememberSaveable { mutableStateOf("spent") }
    var amount by rememberSaveable { mutableStateOf("") }
    var person by rememberSaveable { mutableStateOf("") }
    var category by rememberSaveable { mutableStateOf("") }
    var method by rememberSaveable { mutableStateOf("") }
    var note by rememberSaveable { mutableStateOf("") }
    var days by rememberSaveable { mutableIntStateOf(0) }
    var error by remember { mutableStateOf("") }
    var account by rememberSaveable { mutableStateOf("") }
    var repeat by rememberSaveable { mutableStateOf("") } // "" does not repeat
    var endOn by rememberSaveable { mutableStateOf(false) } // a flag of its own: a day before today is a valid end day, so no day number can mean "none"
    var untilDays by rememberSaveable { mutableIntStateOf(0) }
    var notify by rememberSaveable { mutableStateOf(true) }
    var via by rememberSaveable { mutableStateOf("") }
    var counter by rememberSaveable { mutableStateOf(BalanceKit.CASH) } // the other side of a Deposit or Withdrawal
    var accounts by remember { mutableStateOf<List<String>>(emptyList()) }
    var types by remember { mutableStateOf<Map<String, String>>(emptyMap()) } // account name to its type, for the link choice
    var link by rememberSaveable { mutableStateOf("") } // Spent or Received as a move to another account (Decision 857); an edited entry keeps its own
    var linkAccount by rememberSaveable { mutableStateOf("") }
    var reload by remember { mutableIntStateOf(0) }
    var book by remember { mutableStateOf<List<JSONObject>?>(null) } // every money entry, for an account's currency
    var picked by rememberSaveable { mutableStateOf("") } // "" follows the entry, else its account, else the default (Decision 875)
    var apply by rememberSaveable { mutableStateOf("entry") } // "entry", "keep" or "switch"
    var choosing by rememberSaveable { mutableStateOf(false) }
    var adding by rememberSaveable { mutableStateOf("") } // "main" or "link": a new account being added here (Decision 860)
    var title by rememberSaveable { mutableStateOf("") } // edit only
    var titleTouched by rememberSaveable { mutableStateOf(false) } // an untouched automatic title follows the entry
    var loaded by rememberSaveable { mutableStateOf(editId == null) }
    var dueMin by rememberSaveable { mutableIntStateOf(0) } // an overdue entry may keep its past due day
    var old by remember { mutableStateOf<JSONObject?>(null) }
    var auto by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(editId) {
        if (editId == null) return@LaunchedEffect
        val e = withContext(Dispatchers.IO) { runCatching { store.alone { store.get(editId) } }.getOrNull() }
        val d = e?.let { runCatching { JSONObject(it.getString("money_json")) }.getOrNull() }
        if (e == null || d == null) { error = "This entry cannot be edited."; return@LaunchedEffect }
        old = d
        if (loaded) return@LaunchedEffect // fields come back with a rotation; only the first load fills them
        fun t(k: String) = if (d.isNull(k)) "" else d.optString(k)
        kind = t("kind"); person = t("person"); category = t("category"); method = t("method"); account = t("account"); via = t("via"); link = t("link")
        counter = t("counter").ifEmpty { BalanceKit.CASH }
        val minor = d.optLong("amount"); amount = "${minor / 100}.${"%02d".format(minor % 100)}"
        note = if (e.isNull("description")) "" else e.optString("description")
        if (MoneyKit.isUpcoming(kind) && d.optLong("due") != 0L) { days = daysFromToday(d.getLong("due")); dueMin = minOf(0, days) }
        repeat = if (MoneyKit.REPEATS.any { it.first == t("repeat") }) t("repeat") else ""
        endOn = d.optLong("until") != 0L && repeat.isNotEmpty()
        if (endOn) untilDays = daysFromToday(d.getLong("until"))
        notify = d.opt("notify") != false
        title = e.optString("label")
        auto = title == MoneyKit.summary(kind, d.optLong("amount"), person.trim(), category.trim(), via, link)
        loaded = true
    }
    LaunchedEffect(reload) {
        val all = withContext(Dispatchers.IO) { runCatching { moneyDetails(store) }.getOrNull() }
        book = all
        val found = all?.let { BalanceKit.balances(it).accounts }.orEmpty()
        accounts = found.map { it.name }; types = found.associate { it.name to it.type }
    }
    val upcoming = MoneyKit.isUpcoming(kind)
    val doneAt = old?.let { if (it.isNull("doneAt")) 0L else it.optLong("doneAt") } ?: 0L
    val finished = editId != null && doneAt != 0L // a done entry is history: its schedule is shown, not edited (Decision 856)
    val schedule = upcoming && !finished
    val named = if (upcoming) "" else account.trim() // the account a currency change can reach
    val fallback = DefaultCurrency.symbol
    fun currencyOf(name: String) = if (name.isBlank()) fallback else CurrencyKit.symbolOf(book.orEmpty(), name, fallback)
    // An edited entry keeps its own; one with none follows the account it was in.
    val entryOwn = old?.let { d -> (if (d.isNull("cur")) "" else d.optString("cur")).ifEmpty { currencyOf(if (d.isNull("account")) "" else d.optString("account")) } }
    val cur = picked.ifEmpty { entryOwn ?: currencyOf(named) }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (finished) {
            val fmt = { t: Long -> DateFormat.getDateInstance(DateFormat.MEDIUM).format(java.util.Date(t)) }
            Text("Done ${fmt(doneAt)}", style = MaterialTheme.typography.titleSmall)
            val rep = old?.let { if (it.isNull("repeat")) "" else it.optString("repeat") }.orEmpty()
            val end = old?.optLong("until") ?: 0L
            MoneyKit.REPEATS.firstOrNull { it.first == rep }?.let { Text("Repeats ${it.second.lowercase()}${if (end != 0L) ", ends ${fmt(end)}" else ""}", style = MaterialTheme.typography.bodySmall) }
            Text("Reopen it on its page to change the due day, repeat or notification.", style = MaterialTheme.typography.bodySmall)
        }
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MoneyKit.ALL.forEach { (key, name) -> FilterChip(kind == key, { if (kind != key) { kind = key; if (editId == null) { link = ""; linkAccount = "" } } }, { Text(name) }) }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(amount, { amount = it }, Modifier.weight(1f), label = { Text("Amount") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            OutlinedButton({ choosing = !choosing }) { Text(cur) }
        }
        if (choosing) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                (listOf(cur, fallback) + CurrencyKit.accountCurrencies(book.orEmpty()).values + CurrencyKit.SYMBOLS).distinct().forEach { s -> FilterChip(cur == s, { picked = s }, { Text(s) }) }
            }
            if (named.isNotEmpty()) {
                Text("Apply to", style = MaterialTheme.typography.labelMedium)
                FilterChip(apply == "entry", { apply = "entry" }, { Text("This entry only") })
                FilterChip(apply == "keep", { apply = "keep" }, { Text("Account too, earlier entries keep theirs") })
                FilterChip(apply == "switch", { apply = "switch" }, { Text("Account and its ${currencyOf(named)} entries, not converted") })
            }
            TextButton({ choosing = false }) { Text("Done") }
        }
        OutlinedTextField(person, { person = it }, Modifier.fillMaxWidth(), label = { Text(if (kind == "received" || kind == "toreceive") "From (optional)" else "To (optional)") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
        OutlinedTextField(category, { category = it }, Modifier.fillMaxWidth(), label = { Text("Category (optional)") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
        OutlinedTextField(method, { method = it }, Modifier.fillMaxWidth(), label = { Text("Paid by, like Cash or UPI (optional)") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
        OutlinedTextField(note, { note = it }, Modifier.fillMaxWidth(), label = { Text("Note (optional)") }, minLines = 2, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        if (!upcoming && accounts.isNotEmpty()) {
            Text("Counts toward (optional)", style = MaterialTheme.typography.labelMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                accounts.forEach { n -> FilterChip(account == n, { account = if (account == n) "" else n; apply = "entry" }, { Text(n) }) }
                FilterChip(adding == "main", { adding = if (adding == "main") "" else "main" }, { Text("+ Add") })
            }
            if (adding == "main") NewAccountPanel(store, ACCOUNT_TYPES, { n -> adding = ""; account = n; apply = "entry"; reload++ }, { adding = "" })
            if (editId == null && (kind == "spent" || kind == "received")) { // a move between two accounts, never counted as Spent or Received (Decision 857)
                Text("Link to another account (optional)", style = MaterialTheme.typography.labelMedium)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(link.isEmpty(), { link = ""; linkAccount = "" }, { Text("None") })
                    MoneyKit.LINKS.getValue(kind).forEach { (name, _) -> FilterChip(link == name, { link = name; linkAccount = "" }, { Text(name) }) }
                }
                if (link.isNotEmpty()) {
                    val fits = MoneyKit.LINKS.getValue(kind).firstOrNull { it.first == link }?.second.orEmpty()
                    val options = accounts.filter { types[it] in fits && !it.trim().equals(account.trim(), ignoreCase = true) }
                    val addable = ACCOUNT_TYPES.filter { it in fits }
                    if (options.isEmpty() && addable.isEmpty()) Text("No account of that kind yet.", style = MaterialTheme.typography.bodySmall)
                    else Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        options.forEach { n -> FilterChip(linkAccount == n, { linkAccount = if (linkAccount == n) "" else n }, { Text(n) }) }
                        if (addable.isNotEmpty()) FilterChip(adding == "link", { adding = if (adding == "link") "" else "link" }, { Text("+ Add") })
                    }
                    if (adding == "link" && addable.isNotEmpty()) NewAccountPanel(store, addable, { n -> adding = ""; linkAccount = n; reload++ }, { adding = "" })
                }
            }
        }
        if (MoneyKit.isBank(kind)) {
            Text("How (optional)", style = MaterialTheme.typography.labelMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MoneyKit.VIA.forEach { (v, name) -> FilterChip(via == v, { via = if (via == v) "" else v }, { Text(name) }) }
            }
            if (accounts.isNotEmpty()) {
                Text("Other side (optional)", style = MaterialTheme.typography.labelMedium)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    accounts.forEach { n -> FilterChip(counter == n, { counter = if (counter == n) "" else n }, { Text(n) }) }
                }
            }
        }
        if (schedule) Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Due", style = MaterialTheme.typography.labelMedium)
            DayStepper(days, dueMin, DateFormat.MEDIUM, { days = it }, Modifier.padding(start = 4.dp))
        }
        if (schedule) Text("Repeat", style = MaterialTheme.typography.labelMedium)
        if (schedule) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(repeat.isEmpty(), { repeat = "" }, { Text("Once") })
            MoneyKit.REPEATS.forEach { (r, name) -> FilterChip(repeat == r, { repeat = r }, { Text(name) }) }
        }
        if (schedule && repeat.isNotEmpty()) {
            Text("End date (optional)", style = MaterialTheme.typography.labelMedium)
            Row(verticalAlignment = Alignment.CenterVertically) {
                FilterChip(!endOn, { endOn = false }, { Text("No end") })
                FilterChip(endOn, { if (!endOn) { endOn = true; untilDays = days } }, { Text("Ends on") }, Modifier.padding(start = 8.dp))
                if (endOn) {
                    val end = maxOf(untilDays, days) // never before the due day
                    DayStepper(end, days, DateFormat.MEDIUM, { untilDays = it }, Modifier.padding(start = 4.dp))
                }
            }
        }
        if (schedule) Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Notify on the due day")
            Switch(notify, { notify = it })
        }
        if (editId != null) OutlinedTextField(title, { title = it; titleTouched = true }, Modifier.fillMaxWidth(), label = { Text("Title") }, supportingText = { if (auto && !titleTouched) Text("Follows the entry") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        // Saving an Upcoming entry asks to notify first (Android 13+); a refusal still saves, only without the alert.
        var pending by remember { mutableStateOf<Long?>(null) }
        val save = { minor: Long ->
            val stamp = CurrencyKit.formCurrency(cur, currencyOf(named), fallback)
            val wider = apply.takeIf { it != "entry" && named.isNotEmpty() }
            // The account's change and the entry are written together or not at all.
            fun together(write: () -> Unit) = store.alone {
                store.transaction {
                    if (wider != null) changeAccountCurrency(store, named, cur, wider == "keep", fallback)
                    write()
                }
            }
            scope.launch {
                val ok = withContext(Dispatchers.IO) {
                    val before = old
                    if (editId != null && before != null) return@withContext runCatching {
                        val until = if (upcoming && repeat.isNotEmpty() && endOn) day(maxOf(untilDays, days)) else null
                        val next = if (finished) MoneyKit.editDone(before, kind, minor, category, method, person, account, via, counter, link) else MoneyKit.edit(before, kind, minor, category, method, person, if (upcoming) day(days) else null, if (upcoming) "" else account, if (upcoming && repeat.isNotEmpty()) repeat else null, via, counter, until, notify, link)
                        val label = if (titleTouched || !auto) title.trim() else MoneyKit.summary(kind, minor, person.trim(), category.trim(), via, link)
                        require(label.isNotEmpty())
                        if (stamp == null) next.remove("cur") else next.put("cur", stamp)
                        together { store.change(editId) { e -> e.put("money_json", next.toString()).put("label", label); if (note.isBlank()) e.remove("description") else e.put("description", note.trim()) } }
                    }.isSuccess.also { if (it) runCatching { DueAlerts.sync(app, store) } }
                    val linked = if (editId == null && (kind == "spent" || kind == "received") && link.isNotEmpty()) MoneyKit.linkedParts(kind, link, account, linkAccount, types) else null
                    runCatching { together { saveMoney(store, linked?.first ?: kind, minor, category, method, person, note, if (upcoming) day(days) else null, if (upcoming) "" else linked?.second ?: account, if (upcoming && repeat.isNotEmpty()) repeat else null, via, linked?.third ?: counter, if (upcoming && repeat.isNotEmpty() && endOn) day(maxOf(untilDays, days)) else null, notify, if (linked != null) link else "", stamp) } }
                        .isSuccess.also { if (it && upcoming) runCatching { DueAlerts.sync(app, store) } }
                }
                if (ok) done() else error = "It could not be saved."
            }
            Unit
        }
        val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { pending?.let(save) }
        Button({
            if (!loaded || book == null) return@Button
            val minor = MoneyKit.parseAmount(amount)
            if (minor == null) { error = "Enter an amount, like 12.50."; return@Button }
            error = ""
            if (editId == null && (kind == "spent" || kind == "received") && link.isNotEmpty() && MoneyKit.linkedParts(kind, link, account, linkAccount, types) == null) {
                error = "Choose the account it moves from or to under Counts toward, and an account to link."; return@Button
            }
            if (schedule && notify && Build.VERSION.SDK_INT >= 33) { pending = minor; ask.launch(Manifest.permission.POST_NOTIFICATIONS) } else save(minor)
        }) { Text("Save") }
        if (editId == null) Text("Time is set to now.", style = MaterialTheme.typography.bodySmall)
    }
}

// Same row shape as the current app: the label is the readable summary, details are in money_json (src/js/app.js).
private fun saveMoney(store: Store, kind: String, minor: Long, category: String, method: String, person: String, note: String, due: Long?, account: String, repeat: String?, via: String, counter: String, until: Long?, notify: Boolean, link: String = "", cur: String? = null): String {
    val id = UUID.randomUUID().toString()
    val now = System.currentTimeMillis()
    val details = MoneyKit.details(kind, minor, category, method, person, now, due, account, repeat, via, counter, until, notify, link)
    if (cur != null) details.put("cur", cur)
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.summary(kind, minor, person.trim(), category.trim(), via, link)).put("money_json", details.toString())
        .put("is_private", 0).put("created_at", now).put("updated_at", now)
    if (MoneyKit.isUpcoming(kind)) entry.put("trial_alarm", 1) // made here, so it notifies here; imported ones still notify in the current app (Decision 832)
    if (note.isNotBlank()) entry.put("description", note.trim())
    store.put(id, entry)
    return id
}
