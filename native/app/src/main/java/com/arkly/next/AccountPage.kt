package com.arkly.next

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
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
    val scope = rememberCoroutineScope()
    var name by rememberSaveable { mutableStateOf("") }
    var type by rememberSaveable { mutableStateOf("bank") }
    var amount by rememberSaveable { mutableStateOf("") }
    var taken by remember { mutableStateOf<Set<String>>(emptySet()) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { taken = withContext(Dispatchers.IO) { runCatching { BalanceKit.accountsOf(moneyDetails(store)).keys }.getOrDefault(emptySet()) } }
    val owed = type == "credit"
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("Account name, like HDFC or Wallet") }, singleLine = true)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("bank", "cash", "prepaid", "credit").forEach { t -> FilterChip(type == t, { type = t }, { Text(BalanceKit.typeLabel(t)) }) }
        }
        OutlinedTextField(amount, { amount = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            label = { Text(if (owed) "Owed now (optional)" else "Balance now (optional)") })
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        Button({
            val minor = if (amount.isBlank()) 0L else MoneyKit.parseAmount(amount)
            when {
                name.isBlank() -> error = "Enter a name."
                BalanceKit.key(name) in taken && BalanceKit.key(name) != BalanceKit.key(BalanceKit.CASH) -> error = "An account with this name exists."
                minor == null -> error = "Enter an amount, like 12.50."
                else -> {
                    error = ""
                    scope.launch {
                        val ok = withContext(Dispatchers.IO) { runCatching { saveAccount(store, name, type, minor) }.isSuccess }
                        if (ok) done() else error = "It could not be saved."
                    }
                }
            }
        }) { Text("Save") }
        Text("Money you record against this account moves its balance from today.", style = MaterialTheme.typography.bodySmall)
    }
}

private fun saveAccount(store: Store, name: String, type: String, minor: Long): String {
    val id = UUID.randomUUID().toString()
    val now = System.currentTimeMillis()
    val entry = JSONObject().put("id", id).put("type", "money").put("_category", "money")
        .put("label", MoneyKit.openingSummary(minor, name)).put("money_json", MoneyKit.openingDetails(name, type, minor, now).toString())
        .put("is_private", 0).put("created_at", now).put("updated_at", now)
    store.put(id, entry)
    return id
}

// The balance of every account, worked out from the money entries each time and never stored (Decision 711).
@Composable
fun BalancePage(store: Store, version: Int) {
    var result by remember { mutableStateOf<BalanceKit.Result?>(null) }
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(version) {
        val r = withContext(Dispatchers.IO) { runCatching { BalanceKit.balances(moneyDetails(store)) } }
        failed = r.isFailure
        result = r.getOrNull()
    }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (failed) Text("The balances could not be worked out.", color = MaterialTheme.colorScheme.error)
        val r = result
        if (r != null) {
            BalanceKit.ORDER.forEach { type ->
                val list = r.accounts.filter { it.type == type }
                if (list.isNotEmpty()) {
                    Text(BalanceKit.typeLabel(type) + " (${list.size})", style = MaterialTheme.typography.titleSmall)
                    list.forEach { a ->
                        Row(Modifier.fillMaxWidth()) {
                            Text(a.name, Modifier.weight(1f))
                            Text(balanceText(a.balance) + if (BalanceKit.isOwed(a.type)) " owed" else "")
                        }
                    }
                }
            }
            if (r.unassignedMoves > 0) Text("Not counted toward an account: ${balanceText(r.unassignedNet)} in ${r.unassignedMoves} entries.", style = MaterialTheme.typography.bodySmall)
            Text("Amounts are shown as entered; nothing is converted.", style = MaterialTheme.typography.bodySmall)
        }
    }
}
