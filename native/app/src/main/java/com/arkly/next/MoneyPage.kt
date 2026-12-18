package com.arkly.next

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
import androidx.compose.ui.unit.dp
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.MoneyKit
import com.arkly.next.store.moneyDetails
import com.arkly.next.store.Store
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
fun MoneyPage(store: Store, done: () -> Unit) {
    val scope = rememberCoroutineScope()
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
    var via by rememberSaveable { mutableStateOf("") }
    var counter by rememberSaveable { mutableStateOf(BalanceKit.CASH) } // the other side of a Deposit or Withdrawal
    var accounts by remember { mutableStateOf<List<String>>(emptyList()) }
    LaunchedEffect(Unit) { accounts = withContext(Dispatchers.IO) { runCatching { BalanceKit.balances(moneyDetails(store)).accounts.map { it.name } }.getOrDefault(emptyList()) } }
    val upcoming = MoneyKit.isUpcoming(kind)
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MoneyKit.ALL.forEach { (key, name) -> FilterChip(kind == key, { kind = key }, { Text(name) }) }
        }
        OutlinedTextField(amount, { amount = it }, Modifier.fillMaxWidth(), label = { Text("Amount") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
        OutlinedTextField(person, { person = it }, Modifier.fillMaxWidth(), label = { Text(if (kind == "received" || kind == "toreceive") "From (optional)" else "To (optional)") }, singleLine = true)
        OutlinedTextField(category, { category = it }, Modifier.fillMaxWidth(), label = { Text("Category (optional)") }, singleLine = true)
        OutlinedTextField(method, { method = it }, Modifier.fillMaxWidth(), label = { Text("Paid by, like Cash or UPI (optional)") }, singleLine = true)
        OutlinedTextField(note, { note = it }, Modifier.fillMaxWidth(), label = { Text("Note (optional)") }, minLines = 2)
        if (!upcoming && accounts.isNotEmpty()) {
            Text("Counts toward (optional)", style = MaterialTheme.typography.labelMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                accounts.forEach { n -> FilterChip(account == n, { account = if (account == n) "" else n }, { Text(n) }) }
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
        if (upcoming) Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Due", style = MaterialTheme.typography.labelMedium)
            FilledTonalIconButton({ days-- }, Modifier.padding(start = 12.dp).size(40.dp), enabled = days > 0) { Text("−") }
            Text(DateFormat.getDateInstance(DateFormat.MEDIUM).format(day(days)), Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.titleSmall)
            FilledTonalIconButton({ days++ }, Modifier.size(40.dp)) { Text("+") }
        }
        if (upcoming) Text("Repeat", style = MaterialTheme.typography.labelMedium)
        if (upcoming) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(repeat.isEmpty(), { repeat = "" }, { Text("Once") })
            MoneyKit.REPEATS.forEach { (r, name) -> FilterChip(repeat == r, { repeat = r }, { Text(name) }) }
        }
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        Button({
            val minor = MoneyKit.parseAmount(amount)
            if (minor == null) { error = "Enter an amount, like 12.50."; return@Button }
            error = ""
            scope.launch {
                val ok = withContext(Dispatchers.IO) { runCatching { saveMoney(store, kind, minor, category, method, person, note, if (upcoming) day(days) else null, if (upcoming) "" else account, if (upcoming && repeat.isNotEmpty()) repeat else null, via, counter) }.isSuccess }
                if (ok) done() else error = "It could not be saved."
            }
        }) { Text("Save") }
        Text("Time is set to now.", style = MaterialTheme.typography.bodySmall)
    }
}

// Same row shape as the current app: the label is the readable summary, details are in money_json (src/js/app.js).
private fun saveMoney(store: Store, kind: String, minor: Long, category: String, method: String, person: String, note: String, due: Long?, account: String, repeat: String?, via: String, counter: String): String {
    val id = UUID.randomUUID().toString()
    val now = System.currentTimeMillis()
    val details = MoneyKit.details(kind, minor, category, method, person, now, due, account, repeat, via, counter)
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.summary(kind, minor, person.trim(), category.trim(), via)).put("money_json", details.toString())
        .put("is_private", 0).put("created_at", now).put("updated_at", now)
    if (note.isNotBlank()) entry.put("description", note.trim())
    store.put(id, entry)
    return id
}
