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
import com.arkly.next.store.MoneyKit
import com.arkly.next.store.Store
import com.arkly.next.store.moneyDetails
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.UUID

/** An amount with the sign of a balance, no symbol (amounts are never converted: Decision 130). */
fun balanceText(minor: Long) = (if (minor < 0) "−" else "") + MoneyKit.formatPlain(Math.abs(minor))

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
    var purpose by rememberSaveable { mutableStateOf("") }
    var taken by remember { mutableStateOf<Set<String>>(emptySet()) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { taken = withContext(Dispatchers.IO) { runCatching { BalanceKit.accountsOf(moneyDetails(store)).keys }.getOrDefault(emptySet()) } }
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
        OutlinedTextField(amount, { amount = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            label = { Text(if (owed) "Owed now (optional)" else if (loan) "Still owed" else if (lent) "Still to receive" else "Balance now (optional)") })
        if (owed) OutlinedTextField(limit, { limit = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), label = { Text("Card limit") })
        if (lent) OutlinedTextField(total, { total = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            label = { Text(if (loan) "Total taken (optional)" else "Total given (optional)") })
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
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
                            val ok = withContext(Dispatchers.IO) { runCatching { saveAccount(store, name, type, minor, if (loan) party else "", all, if (type == "finance") purpose else "") }.isSuccess }
                            if (!ok) error = "It could not be saved."
                            else if (lim == null || withContext(Dispatchers.IO) { runCatching { saveLimit(store, name, lim, null, null) }.isSuccess }) onSaved(name.trim().take(40))
                            else error = "The card was added, but its limit was not saved. Set it from the card's page."
                        }
                    }
                }
            }) { Text("Save") }
            if (onCancel != null) TextButton(onCancel) { Text("Cancel") }
        }
        Text("Money you record against this account moves its balance from today.", style = MaterialTheme.typography.bodySmall)
    }
}

private fun saveAccount(store: Store, name: String, type: String, minor: Long, party: String = "", total: Long? = null, purpose: String = ""): String {
    val id = UUID.randomUUID().toString()
    val now = System.currentTimeMillis()
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.openingSummary(minor, name)).put("money_json", MoneyKit.openingDetails(name, type, minor, now, party, total, purpose).toString())
        .put("is_private", 0).put("created_at", now).put("updated_at", now)
    store.put(id, entry)
    return id
}

// The balance of every account, worked out from the money entries each time and never stored (Decision 711).
@Composable
fun BalancePage(store: Store, version: Int, correct: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var result by remember { mutableStateOf<BalanceKit.Result?>(null) }
    var failed by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    var reviveFailed by remember { mutableStateOf(false) }
    LaunchedEffect(version, reload) {
        val r = withContext(Dispatchers.IO) { runCatching { BalanceKit.balances(moneyDetails(store)) } }
        failed = r.isFailure
        result = r.getOrNull()
    }
    Column(Modifier.verticalScroll(rememberScrollState())) {
        if (failed) Text("The balances could not be worked out.", color = MaterialTheme.colorScheme.error)
        val r = result
        if (r != null) {
            BalanceKit.ORDER.forEach { type ->
                val list = r.accounts.filter { it.type == type }
                if (list.isNotEmpty()) {
                    Text(BalanceKit.typeLabel(type) + " (${list.size})", Modifier.padding(top = 16.dp, bottom = 8.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    list.forEach { a ->
                        Surface({ correct(a.name) }, Modifier.fillMaxWidth().padding(bottom = 8.dp), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
                            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(a.name, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(balanceText(a.balance), style = MaterialTheme.typography.titleMedium, color = if (a.balance < 0) MaterialTheme.colorScheme.error else Color.Unspecified)
                                    if (BalanceKit.isOwed(a.type)) Text("owed", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }
            if (reviveFailed) Text("It could not be revived.", color = MaterialTheme.colorScheme.error)
            if (r.closed.isNotEmpty()) {
                Text("Closed accounts (${r.closed.size})", Modifier.padding(top = 16.dp, bottom = 8.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                r.closed.forEach { a ->
                    Surface(Modifier.fillMaxWidth().padding(bottom = 8.dp), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
                        Row(Modifier.padding(start = 16.dp, top = 8.dp, bottom = 8.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(a.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(BalanceKit.typeLabel(a.type), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            OutlinedButton({
                                scope.launch { if (withContext(Dispatchers.IO) { runCatching { saveDetails(store, a.name, null) }.isSuccess }) reload++ else reviveFailed = true }
                            }) { Text("Revive") }
                        }
                    }
                }
            }
            if (r.unassignedMoves > 0) Text("Not counted toward an account: ${balanceText(r.unassignedNet)} in ${r.unassignedMoves} entries.", Modifier.padding(top = 16.dp), style = MaterialTheme.typography.bodySmall)
            Text("Amounts are shown as entered; nothing is converted. Tap an account to correct its balance or close it.", Modifier.padding(top = 8.dp, bottom = 16.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

// A Balance correction: say what the account should show, why, and what for; the difference is kept as an entry (Decision 843).
@Composable
fun CorrectPage(store: Store, account: String, changed: () -> Unit = {}, done: () -> Unit) {
    val scope = rememberCoroutineScope()
    var current by remember { mutableStateOf<Long?>(null) }
    var type by remember { mutableStateOf("") }
    var target by rememberSaveable { mutableStateOf("") }
    var reason by rememberSaveable { mutableStateOf("") }
    var note by rememberSaveable { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(account) {
        val a = withContext(Dispatchers.IO) { runCatching { BalanceKit.balances(moneyDetails(store)).accounts.firstOrNull { it.key == BalanceKit.key(account) } }.getOrNull() }
        current = a?.balance
        type = a?.type.orEmpty()
    }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
            Column(Modifier.padding(16.dp)) {
                Text(account, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(current?.let { "It shows " + balanceText(it) } ?: "Working out the balance…", Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        current?.let { if (type == "credit") LimitCard(store, account, it, changed) }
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
                        val ok = withContext(Dispatchers.IO) { runCatching { saveCorrection(store, account, now, want, reason, note) }.isSuccess }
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
                        val ok = withContext(Dispatchers.IO) { runCatching { check(BalanceKit.balances(moneyDetails(store)).accounts.firstOrNull { it.key == BalanceKit.key(account) }?.balance == 0L); saveDetails(store, account, System.currentTimeMillis()) }.isSuccess }
                        if (ok) done() else error = "It could not be closed."
                    }
                }) { Text(if (sure) "Tap again to close $account" else "Close account") }
                Text("A closed account leaves the lists; its entries stay. Revive it from Balance.", style = MaterialTheme.typography.bodySmall)
            } else Text("Only an account at zero can close.", style = MaterialTheme.typography.bodySmall)
        }
    }
}

private fun saveLimit(store: Store, account: String, to: Long, from: Long?, reason: String?): String {
    val id = UUID.randomUUID().toString()
    val at = System.currentTimeMillis()
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.limitSummary(to)).put("money_json", MoneyKit.limitDetails(account, to, from, reason, at).toString())
        .put("is_private", 0).put("created_at", at).put("updated_at", at)
    store.put(id, entry)
    return id
}

// A credit card's limit and what is left of it; Set limit, or Change limit with a reason (src/js/accountbook.js openLimitDialog, Decisions 726, 747).
@Composable
private fun LimitCard(store: Store, account: String, owed: Long, changed: () -> Unit) {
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
            Text(if (had == null) "No card limit set" else "Card limit ${MoneyKit.formatPlain(had)}", style = MaterialTheme.typography.titleMedium)
            if (had != null) Text("Remaining ${balanceText(BalanceKit.availableOf(had, owed))}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button({
                        val p = MoneyKit.parseAmount(value)
                        when {
                            p == null -> error = "Enter the limit above zero, like 50,000.00."
                            p == had -> error = "That is the limit already."
                            had != null && reason.isEmpty() -> error = "Pick why it is changing."
                            else -> {
                                error = ""
                                scope.launch {
                                    val ok = withContext(Dispatchers.IO) { runCatching { saveLimit(store, account, p, had, if (had == null) null else reason) }.isSuccess }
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

private fun saveCorrection(store: Store, account: String, now: Long, want: Long, reason: String, note: String): String {
    val up = want > now
    val amount = Math.abs(want - now)
    val id = UUID.randomUUID().toString()
    val at = System.currentTimeMillis()
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.adjustSummary(up, amount, account)).put("money_json", MoneyKit.adjustDetails(account, up, amount, reason, note, at, now, want).toString())
        .put("is_private", 0).put("created_at", at).put("updated_at", at)
    store.put(id, entry)
    return id
}
