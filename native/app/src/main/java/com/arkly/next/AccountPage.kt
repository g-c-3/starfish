@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.CurrencyKit
import com.arkly.next.store.MoneyKit
import com.arkly.next.store.Store
import com.arkly.next.store.changeAccountCurrency
import com.arkly.next.store.moneyDetails
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.UUID

/** An amount with the sign of a balance, no symbol (amounts are never converted: Decision 130). */
fun balanceText(minor: Long) = (if (minor < 0) "−" else "") + MoneyKit.formatPlain(Math.abs(minor))

/** The same with the account's symbol (Decision 874). */
fun amountIn(minor: Long, symbol: String) = CurrencyKit.withSymbol(balanceText(minor), symbol)

private class Book(val symbol: String, val account: BalanceKit.Account?)

/** An account's balance in its own book: the entries of its currency (Decision 770). */
private fun bookBalance(store: Store, account: String): Book {
    val g = CurrencyKit.bookOf(moneyDetails(store), BalanceKit.key(account), DefaultCurrency.symbol)
    return Book(g.symbol, BalanceKit.balances(g.items).accounts.firstOrNull { it.key == BalanceKit.key(account) })
}

// Add an account: an Opening balance entry names it, gives its type and what it starts with (src/js/app.js addAccount, Decisions 711 to 714).
@Composable
fun AccountPage(store: Store, done: () -> Unit) {
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NewAccountPanel(store, ACCOUNT_TYPES, { done() })
    }
}

/** The types an account can be added as (Decisions 711 to 714, 861). */
val ACCOUNT_TYPES = listOf("bank", "cash", "prepaid", "credit", "loan", "finance")

/** The fields and Save of a new account, on its own page and inside Add money (Decision 860); [allowed] are the types offered, [onSaved] gets the saved name. */
@Composable
fun NewAccountPanel(store: Store, allowed: List<String>, onSaved: (String) -> Unit, onCancel: (() -> Unit)? = null) {
    val scope = rememberCoroutineScope()
    var name by rememberSaveable { mutableStateOf("") }
    var type by rememberSaveable { mutableStateOf(allowed.first()) }
    var amount by rememberSaveable { mutableStateOf("") }
    var party by rememberSaveable { mutableStateOf("") } // the lender of a loan
    var total by rememberSaveable { mutableStateOf("") } // what was taken or given in all
    var limit by rememberSaveable { mutableStateOf("") } // a credit card's limit (Decision 726)
    var cur by rememberSaveable { mutableStateOf(DefaultCurrency.symbol) } // the account's own currency (Decision 774)
    var purpose by rememberSaveable { mutableStateOf("") }
    var number by rememberSaveable { mutableStateOf("") }
    var notes by rememberSaveable { mutableStateOf("") }
    var taken by remember { mutableStateOf<Set<String>>(emptySet()) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { taken = withContext(Dispatchers.IO) { runCatching { BalanceKit.accountsOf(moneyDetails(store)).keys }.getOrDefault(emptySet()) } }
    FormGuard(name, type, amount, party, total, limit, cur, purpose, number, notes)
    val owed = type == "credit"
    val loan = type == "loan"
    val lent = loan || type == "finance"
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), singleLine = true,
            label = { Text(if (loan) "Loan name" else if (lent) "Borrower" else if (type == "credit" || type == "prepaid") "Card name" else "Account name, like HDFC or Wallet") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
        if (allowed.size > 1) {
            Text("Type", style = MaterialTheme.typography.labelMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                allowed.forEach { t -> FilterChip(type == t, { type = t }, { Text(if (t == "loan") "Loan" else BalanceKit.typeLabel(t)) }) }
            }
        }
        if (loan) OutlinedTextField(party, { party = it }, Modifier.fillMaxWidth(), label = { Text("Lender") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
        if (type == "finance") OutlinedTextField(purpose, { purpose = it }, Modifier.fillMaxWidth(), label = { Text("Purpose (optional)") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        if (type != "cash") OutlinedTextField(number, { number = it.take(40) }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), label = { Text(numberLabel(type)) })
        OutlinedTextField(notes, { notes = it.take(200) }, Modifier.fillMaxWidth(), label = { Text("Notes (optional)") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        Text("Currency", style = MaterialTheme.typography.labelMedium)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            (listOf(DefaultCurrency.symbol) + CurrencyKit.SYMBOLS).distinct().forEach { s -> FilterChip(cur == s, { cur = s }, { Text(s) }) }
        }
        OutlinedTextField(amount, { amount = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            label = { Text(if (owed) "Owed now (optional)" else if (loan) "Still owed" else if (lent) "Still to receive" else "Balance now (optional)") })
        if (owed) OutlinedTextField(limit, { limit = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), label = { Text("Card limit") })
        if (lent) OutlinedTextField(total, { total = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            label = { Text(if (loan) "Total taken (optional)" else "Total given (optional)") })
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Button({
                val minor = if (amount.isBlank()) 0L else MoneyKit.parseAmount(amount)
                val all = if (!lent || total.isBlank()) null else MoneyKit.parseAmount(total)
                val lim = if (owed) MoneyKit.parseAmount(limit) else null // the current app needs a credit card's limit
                when {
                    name.isBlank() -> error = "Enter a name."
                    loan && party.isBlank() -> error = "Enter the lender."
                    lent && amount.isBlank() -> error = "Enter what is still ${if (loan) "owed" else "to receive"}."
                    lent && total.isNotBlank() && all == null -> error = "Enter the total, like 12.50."
                    BalanceKit.key(name) in taken && BalanceKit.key(name) != BalanceKit.key(BalanceKit.CASH) -> error = "An account with this name exists."
                    owed && lim == null -> error = "Enter the card limit above zero, like 50,000.00."
                    minor == null -> error = "Enter an amount, like 12.50."
                    else -> {
                        error = ""
                        scope.launch {
                            val own = cur.takeIf { it != DefaultCurrency.symbol } // the default is not stored
                            val ok = withContext(Dispatchers.IO) { runCatching { saveNewAccount(store, name, type, minor, if (loan) party else "", all, if (type == "finance") purpose else "", lim, own, if (type == "cash") "" else number, notes) }.isSuccess }
                            if (ok) onSaved(name.trim().take(40)) else error = "It could not be saved."
                        }
                    }
                }
            }) { Text("Save") }
            if (onCancel != null) TextButton(onCancel) { Text("Cancel") }
        }
        Text("Money you record against this account moves its balance from today.", style = MaterialTheme.typography.bodySmall)
    }
}

// The opening balance, the first limit and the currency are saved together or not at all.
private fun saveNewAccount(store: Store, name: String, type: String, minor: Long, party: String, total: Long?, purpose: String, limit: Long?, cur: String?, number: String, notes: String) = store.transaction {
    saveAccount(store, name, type, minor, party, total, purpose, cur)
    if (limit != null) saveLimit(store, name, limit, null, null, cur)
    if (cur != null || number.isNotBlank() || notes.isNotBlank()) saveFirstDetails(store, name, cur, number, notes) // one entry holds all three
}

private fun saveFirstDetails(store: Store, account: String, cur: String?, number: String, notes: String) {
    val id = UUID.randomUUID().toString()
    val at = System.currentTimeMillis()
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.accountDetailsSummary()).put("money_json", MoneyKit.accountDetails(account, JSONObject().put("number", number).put("notes", notes), null, at, cur).toString())
        .put("is_private", 0).put("created_at", at).put("updated_at", at)
    store.put(id, entry)
}

private fun saveAccount(store: Store, name: String, type: String, minor: Long, party: String = "", total: Long? = null, purpose: String = "", cur: String? = null): String {
    val id = UUID.randomUUID().toString()
    val now = System.currentTimeMillis()
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.openingSummary(minor, name)).put("money_json", MoneyKit.openingDetails(name, type, minor, now, party, total, purpose, cur).toString())
        .put("is_private", 0).put("created_at", now).put("updated_at", now)
    store.put(id, entry)
    return id
}

// The balance of every account, worked out from the money entries each time and never stored (Decision 711).
@Composable
fun BalancePage(store: Store, version: Int, review: () -> Unit, correct: (String) -> Unit) {
    var result by remember { mutableStateOf<BalanceKit.Result?>(null) }
    var ahead by remember { mutableStateOf<Map<Pair<String, String>, Long>>(emptyMap()) } // by currency and account: the balance with open Upcoming entries (Decision 881)
    var sections by remember { mutableStateOf<List<Pair<String, List<BalanceKit.Account>>>>(emptyList()) } // one list per currency, the default first (Decision 769)
    var failed by remember { mutableStateOf(false) }
    var unassigned by remember { mutableIntStateOf(0) }
    var reload by remember { mutableIntStateOf(0) }
    var labels by remember { mutableStateOf<Map<String, String>>(emptyMap()) } // "Name *123" by account key
    LaunchedEffect(version, reload) {
        val r = withContext(Dispatchers.IO) {
            runCatching {
                val all = moneyDetails(store)
                val groups = CurrencyKit.splitByCurrency(all, DefaultCurrency.symbol).map { g ->
                    val inGroup = BalanceKit.balances(g.items)
                    g.symbol to CurrencyKit.accountsIn(g, inGroup.accounts, all, DefaultCurrency.symbol) to inGroup
                }
                // Closed accounts and entries without an account come once, from all the entries; their amounts are not added across currencies.
                val later = CurrencyKit.splitByCurrency(all, DefaultCurrency.symbol).flatMap { g -> BalanceKit.balances(g.items, true).accounts.map { (g.symbol to it.key) to it.balance } }.toMap()
                ahead = later
                labels = BalanceKit.balances(all).accounts.associate { it.key to BalanceKit.shownName(all, it.name) }
                Triple(BalanceKit.balances(all), groups.map { it.first }, groups.sumOf { it.second.unassignedMoves })
            }
        }
        failed = r.isFailure
        result = r.getOrNull()?.first
        sections = r.getOrNull()?.second.orEmpty()
        unassigned = r.getOrNull()?.third ?: 0
    }
    Column(Modifier.verticalScroll(rememberScrollState())) {
        if (failed) Text("The balances could not be worked out.", color = MaterialTheme.colorScheme.error)
        val r = result
        if (r != null) {
            val multi = sections.size > 1
            sections.forEach { (sym, accounts) -> BalanceKit.ORDER.forEach { type ->
                val list = accounts.filter { it.type == type }
                val show = { v: Long -> amountIn(v, sym) } // the symbol joins the headings only with more than one currency
                if (list.isNotEmpty()) {
                    Text(BalanceKit.typeLabel(type) + (if (multi) " · $sym" else "") + " (${list.size})", Modifier.padding(top = 16.dp, bottom = 8.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    list.forEach { a ->
                        Surface({ correct(a.name) }, Modifier.fillMaxWidth().padding(bottom = 8.dp), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
                            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(labels[a.key] ?: a.name, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(show(a.balance), style = MaterialTheme.typography.titleMedium, color = if (a.balance < 0) MaterialTheme.colorScheme.error else Color.Unspecified)
                                    if (BalanceKit.isOwed(a.type)) Text("owed", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    val next = ahead[sym to a.key]
                                    if (next != null && next != a.balance) Text("Expected ${show(next)}" + if (BalanceKit.isOwed(a.type)) " owed" else "", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            } }
            ClosedAccounts(store, r.closed, reload) { reload++ }
            if (unassigned > 0) Text(if (sections.size > 1) "Not counted toward an account: $unassigned entries." else "Not counted toward an account: ${amountIn(r.unassignedNet, DefaultCurrency.symbol)} in $unassigned entries.", Modifier.padding(top = 16.dp), style = MaterialTheme.typography.bodySmall)
            if (unassigned > 0) OutlinedButton(review) { Text("Review") }
            Text("Amounts are shown as entered; nothing is converted. Tap an account to correct its balance or close it.", Modifier.padding(top = 8.dp, bottom = 16.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** Closed accounts with their history and Revive, on Balance and under Money settings. */
@Composable
fun ClosedAccounts(store: Store, closed: List<BalanceKit.Account>, tick: Int, changed: () -> Unit) {
    val scope = rememberCoroutineScope()
    var reviveFailed by remember { mutableStateOf(false) }
    var confirming by remember { mutableStateOf("") } // the closed account whose Revive waits for a second tap (Decisions 728, 869)
    var reviewing by rememberSaveable { mutableStateOf("") } // the closed account whose history is open (Decision 880)
    Column {
            if (reviveFailed) Text("It could not be revived.", color = MaterialTheme.colorScheme.error)
            if (closed.isNotEmpty()) {
                Text("Closed accounts (${closed.size})", Modifier.padding(top = 16.dp, bottom = 8.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                closed.forEach { a ->
                    Surface(Modifier.fillMaxWidth().padding(bottom = 8.dp), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
                        Row(Modifier.padding(start = 16.dp, top = 8.dp, bottom = 8.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f).clickable { reviewing = if (reviewing == a.key) "" else a.key }) {
                                Text(a.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(BalanceKit.typeLabel(a.type) + if (reviewing == a.key) " · tap to hide history" else " · tap for history", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                if (confirming == a.key) Text("It returns to your lists and account choices.", style = MaterialTheme.typography.bodySmall)
                            }
                            OutlinedButton({
                                if (confirming != a.key) { confirming = a.key; reviveFailed = false }
                                else scope.launch {
                                    confirming = ""
                                    if (withContext(Dispatchers.IO) { runCatching { saveDetails(store, a.name, null) }.isSuccess }) changed() else reviveFailed = true
                                }
                            }) { Text(if (confirming == a.key) "Tap again to revive" else "Revive") }
                        }
                    }
                    if (reviewing == a.key) key(a.key) {
                        Box(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp)) { AccountHistory(store, a.name, tick) }
                    }
                }
            }
    }
}

// A Balance correction: say what the account should show, why, and what for; the difference is kept as an entry (Decision 843).
@Composable
fun CorrectPage(store: Store, account: String, changed: () -> Unit = {}, match: () -> Unit = {}, edit: () -> Unit = {}, done: () -> Unit) {
    val scope = rememberCoroutineScope()
    var current by remember { mutableStateOf<Long?>(null) }
    var type by remember { mutableStateOf("") }
    var sym by remember { mutableStateOf(DefaultCurrency.symbol) }
    var target by rememberSaveable { mutableStateOf("") }
    var reason by rememberSaveable { mutableStateOf("") }
    var note by rememberSaveable { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var own by remember { mutableStateOf<String?>(null) } // the account's currency; the book shown can still be the old one
    var tick by remember { mutableIntStateOf(0) }
    var label by remember { mutableStateOf(account) }
    var about by remember { mutableStateOf("") } // the account's notes
    LaunchedEffect(account, tick) {
        withContext(Dispatchers.IO) { runCatching { moneyDetails(store) } }.onSuccess { all ->
            label = BalanceKit.shownName(all, account)
            about = BalanceKit.latestDetails(all, account)?.let { if (it.isNull("notes")) "" else it.optString("notes") }.orEmpty()
        }
        val b = withContext(Dispatchers.IO) { runCatching { bookBalance(store, account) }.getOrNull() }
        own = withContext(Dispatchers.IO) { runCatching { CurrencyKit.symbolOf(moneyDetails(store), account, DefaultCurrency.symbol) }.getOrNull() }
        val a = b?.account
        sym = b?.symbol ?: DefaultCurrency.symbol
        current = a?.balance
        type = a?.type.orEmpty()
    }
    FormGuard(target, reason, note)
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
            Column(Modifier.padding(16.dp)) {
                Text(account, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(current?.let { "It shows " + amountIn(it, sym) } ?: "Working out the balance…", Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            OutlinedButton(match) { Text("Match statement") }
            if (BalanceKit.key(account) != BalanceKit.key(BalanceKit.CASH)) OutlinedButton(edit) { Text("Edit account") }
        }
        current?.let { if (type == "credit") LimitCard(store, account, it, sym, changed) }
        own?.let { CurrencyCard(store, account, it, sym) { tick++; changed() } }
        OutlinedTextField(target, { target = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), label = { Text("It should show") })
        Text("Reason", style = MaterialTheme.typography.labelMedium)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MoneyKit.ADJUST_REASONS.forEach { (r, name) -> FilterChip(reason == r, { reason = r }, { Text(name) }) }
        }
        OutlinedTextField(note, { note = it }, Modifier.fillMaxWidth(), label = { Text("What for") }, minLines = 2, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        Button({
            val now = current ?: return@Button
            val want = if (Regex("^0+([.,]0{1,2})?$").matches(target.trim())) 0L else MoneyKit.parseAmount(target)
            when {
                want == null -> error = "Enter the balance, like 1,250.00."
                want == now -> error = "That is what it shows already."
                reason.isEmpty() -> error = "Pick a reason."
                note.isBlank() -> error = "Say what it is for."
                else -> {
                    error = ""
                    scope.launch {
                        val ok = withContext(Dispatchers.IO) { runCatching { saveCorrection(store, account, now, want, reason, note, sym.takeIf { it != DefaultCurrency.symbol }) }.isSuccess }
                        if (ok) done() else error = "It could not be saved."
                    }
                }
            }
        }, enabled = current != null) { Text("Save correction") }
        Text("Corrections cannot take a balance below 0 here yet.", style = MaterialTheme.typography.bodySmall)
        if (BalanceKit.key(account) != BalanceKit.key(BalanceKit.CASH) && current != null) { // Close replaces Delete: entries stay, only an account at zero closes (Decision 858)
            if (current == 0L) {
                var sure by remember { mutableStateOf(false) } // a second tap confirms
                OutlinedButton({
                    if (!sure) sure = true else scope.launch {
                        val ok = withContext(Dispatchers.IO) { runCatching { check(bookBalance(store, account).account?.balance == 0L); saveDetails(store, account, System.currentTimeMillis()) }.isSuccess }
                        if (ok) done() else error = "It could not be closed."
                    }
                }) { Text(if (sure) "Tap again to close $account" else "Close account") }
                Text("A closed account leaves the lists; its entries stay. Revive it from Balance.", style = MaterialTheme.typography.bodySmall)
            } else Text("Only an account at zero can close.", style = MaterialTheme.typography.bodySmall)
        }
        AccountHistory(store, account, tick)
    }
}

private fun saveLimit(store: Store, account: String, to: Long, from: Long?, reason: String?, cur: String? = null): String {
    val id = UUID.randomUUID().toString()
    val at = System.currentTimeMillis()
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.limitSummary(to)).put("money_json", MoneyKit.limitDetails(account, to, from, reason, at, cur).toString())
        .put("is_private", 0).put("created_at", at).put("updated_at", at)
    store.put(id, entry)
    return id
}

// A credit card's limit and what is left of it; Set limit, or Change limit with a reason (src/js/accountbook.js openLimitDialog, Decisions 726, 747).
@Composable
private fun LimitCard(store: Store, account: String, owed: Long, sym: String, changed: () -> Unit) {
    val scope = rememberCoroutineScope()
    var limit by remember { mutableStateOf<Long?>(null) }
    var loaded by remember { mutableStateOf(false) }
    var open by rememberSaveable { mutableStateOf(false) }
    var value by rememberSaveable { mutableStateOf("") }
    var reason by rememberSaveable { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var tick by remember { mutableIntStateOf(0) }
    LaunchedEffect(account, tick) {
        limit = withContext(Dispatchers.IO) { runCatching { BalanceKit.limitOf(moneyDetails(store), account) }.getOrNull() }
        loaded = true
    }
    if (!loaded) return
    val had = limit
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(if (had == null) "No card limit set" else "Card limit ${amountIn(had, sym)}", style = MaterialTheme.typography.titleMedium)
            if (had != null) Text("Remaining ${amountIn(BalanceKit.availableOf(had, owed), sym)}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (!open) OutlinedButton({ open = true }) { Text(if (had == null) "Set limit" else "Change limit") }
            else {
                OutlinedTextField(value, { value = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), label = { Text("Card limit") })
                if (had != null) {
                    Text("Why is it changing?", style = MaterialTheme.typography.labelMedium)
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        MoneyKit.LIMIT_REASONS.forEach { (r, name) -> FilterChip(reason == r, { reason = r }, { Text(name) }) }
                    }
                }
                if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Button({
                        val p = MoneyKit.parseAmount(value)
                        when {
                            p == null -> error = "Enter the limit above zero, like 50,000.00."
                            p == had -> error = "That is the limit already."
                            had != null && reason.isEmpty() -> error = "Pick why it is changing."
                            else -> {
                                error = ""
                                scope.launch {
                                    val ok = withContext(Dispatchers.IO) { runCatching { saveLimit(store, account, p, had, if (had == null) null else reason, sym.takeIf { it != DefaultCurrency.symbol }) }.isSuccess }
                                    if (ok) { open = false; value = ""; reason = ""; tick++; changed() } else error = "It could not be saved."
                                }
                            }
                        }
                    }) { Text("Save") }
                    TextButton({ open = false; value = ""; reason = ""; error = "" }) { Text("Cancel") }
                }
            }
        }
    }
}

// The account's currency and a change of it (src/js/curbutton.js, Decisions 775, 872).
@Composable
private fun CurrencyCard(store: Store, account: String, own: String, shown: String, changed: () -> Unit) {
    val scope = rememberCoroutineScope()
    var open by rememberSaveable { mutableStateOf(false) }
    var picked by rememberSaveable { mutableStateOf("") }
    var keep by rememberSaveable { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Currency $own", style = MaterialTheme.typography.titleMedium)
            if (own != shown) Text("Earlier entries keep their currency. The balance above is in $shown until there is an entry in $own.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (!open) OutlinedButton({ picked = own; keep = true; error = ""; open = true }) { Text("Change currency") }
            else {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    (listOf(own, DefaultCurrency.symbol) + CurrencyKit.SYMBOLS).distinct().forEach { s -> FilterChip(picked == s, { picked = s }, { Text(s) }) }
                }
                Text("Apply to", style = MaterialTheme.typography.labelMedium)
                FilterChip(keep, { keep = true }, { Text("Account too, earlier entries keep theirs") })
                FilterChip(!keep, { keep = false }, { Text("Account and its $own entries, not converted") })
                if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Button({
                        if (picked == own) error = "That is the currency already."
                        else {
                            error = ""
                            busy = true
                            scope.launch {
                                val ok = withContext(Dispatchers.IO) { runCatching { changeAccountCurrency(store, account, picked, keep, DefaultCurrency.symbol) }.isSuccess }
                                busy = false
                                if (ok) { open = false; changed() } else error = "It could not be changed. Nothing was altered."
                            }
                        }
                    }, enabled = !busy) { Text(if (busy) "Changing…" else "Save") }
                    TextButton({ open = false; error = "" }, enabled = !busy) { Text("Cancel") }
                }
            }
        }
    }
}

// A `details` entry closes an account (closedAt) or opens it again (null); its number and notes carry over (Decisions 727, 728, 858).
private fun saveDetails(store: Store, account: String, closedAt: Long?): String {
    val id = UUID.randomUUID().toString()
    val at = System.currentTimeMillis()
    val d = MoneyKit.accountDetails(account, BalanceKit.latestDetails(moneyDetails(store), account), closedAt, at)
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.accountDetailsSummary()).put("money_json", d.toString())
        .put("is_private", 0).put("created_at", at).put("updated_at", at)
    store.put(id, entry)
    return id
}

internal fun saveCorrection(store: Store, account: String, now: Long, want: Long, reason: String, note: String, cur: String? = null, at: Long = System.currentTimeMillis()): String {
    val up = want > now
    val amount = Math.abs(want - now)
    val id = UUID.randomUUID().toString()
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.adjustSummary(up, amount, account)).put("money_json", MoneyKit.adjustDetails(account, up, amount, reason, note, at, now, want, cur).toString())
        .put("is_private", 0).put("created_at", at).put("updated_at", at)
    store.put(id, entry)
    return id
}
