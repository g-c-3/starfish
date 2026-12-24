package com.arkly.next

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.Alignment
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.MoneyKit
import com.arkly.next.store.RenameKit
import com.arkly.next.store.Store
import com.arkly.next.store.editAccount
import com.arkly.next.store.moneyDetails
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.DateFormat

/** "Card number" for the two card types, "Account number" for the rest (src/js/accountbook.js). */
fun numberLabel(type: String) = if (type == "credit" || type == "prepaid") "Card number (optional)" else "Account number (optional)"

/** Name, number and notes of an account and its Opening balance (Decisions 897, 898). A new name is asked for twice, with how many entries it changes. */
@Composable
fun EditAccountPage(store: Store, account: String, done: (String) -> Unit) {
    var name by rememberSaveable { mutableStateOf(account) }
    var number by rememberSaveable { mutableStateOf("") }
    var notes by rememberSaveable { mutableStateOf("") }
    var filled by rememberSaveable { mutableStateOf(false) }
    var type by remember { mutableStateOf("") }
    var named by remember { mutableStateOf(0) } // entries that name the account
    var sure by remember { mutableStateOf("") } // the new name the second tap confirms
    var error by remember { mutableStateOf("") }
    // The Opening balance (Decision 898); an account known only from entries has none.
    var first by remember { mutableStateOf<JSONObject?>(null) }
    var amount by rememberSaveable { mutableStateOf("") }
    var day by rememberSaveable { mutableIntStateOf(0) } // from today
    var was by rememberSaveable { mutableIntStateOf(0) } // the day it has now
    var party by rememberSaveable { mutableStateOf("") }
    var total by rememberSaveable { mutableStateOf("") }
    var purpose by rememberSaveable { mutableStateOf("") }
    var symbol by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(account) {
        val read = withContext(Dispatchers.IO) { runCatching { moneyDetails(store) } }.getOrNull()
        if (read == null) { error = "The account could not be read."; return@LaunchedEffect }
        val key = BalanceKit.key(account)
        val found = BalanceKit.accountsOf(read)[key]
        type = found?.type.orEmpty()
        val opening = RenameKit.openingOf(read, account)
        first = opening
        symbol = opening?.let { if (it.isNull("cur")) "" else it.optString("cur") }.orEmpty().ifEmpty { DefaultCurrency.symbol }
        named = read.count { RenameKit.renameIn(it, key, account) != null }
        if (!filled) {
            val latest = BalanceKit.latestDetails(read, account)
            number = latest?.let { if (it.isNull("number")) "" else it.optString("number") }.orEmpty()
            notes = latest?.let { if (it.isNull("notes")) "" else it.optString("notes") }.orEmpty()
            fun plain(m: Long) = "${m / 100}.${"%02d".format(m % 100)}"
            fun text(k: String) = opening?.let { if (it.isNull(k)) "" else it.optString(k) }.orEmpty()
            if (opening != null) {
                amount = plain(opening.optLong("amount"))
                was = daysFromToday(opening.optLong("at")); day = was
                party = text("party"); purpose = text("purpose")
                total = if (opening.optLong("total") > 0) plain(opening.optLong("total")) else ""
            }
            filled = true
        }
    }
    FormGuard(name, number, notes, amount, day, party, total, purpose, ready = filled)
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(name, { name = it.take(40); error = "" }, Modifier.fillMaxWidth(), label = { Text("Name") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
        OutlinedTextField(number, { number = it.take(40) }, Modifier.fillMaxWidth(), label = { Text(numberLabel(type)) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
        Text("Only the last three digits are shown elsewhere.", style = MaterialTheme.typography.bodySmall)
        OutlinedTextField(notes, { notes = it.take(200) }, Modifier.fillMaxWidth(), label = { Text("Notes (optional)") }, minLines = 2, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        val loan = type == "loan"
        val lent = loan || type == "finance"
        if (first != null) {
            OutlinedTextField(amount, { amount = it; error = "" }, Modifier.fillMaxWidth(), label = { Text("Opening amount ($symbol)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Opening day", style = MaterialTheme.typography.labelMedium)
                DayStepper(day, -36500, DateFormat.MEDIUM, { day = it }, Modifier.padding(start = 4.dp))
            }
            Text("Entries before this day are not counted.", style = MaterialTheme.typography.bodySmall)
            if (loan) OutlinedTextField(party, { party = it.take(40); error = "" }, Modifier.fillMaxWidth(), label = { Text("Lender") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
            if (type == "finance") OutlinedTextField(purpose, { purpose = it.take(80) }, Modifier.fillMaxWidth(), label = { Text("Purpose (optional)") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
            if (lent) OutlinedTextField(total, { total = it; error = "" }, Modifier.fillMaxWidth(), label = { Text(if (loan) "Total taken (optional)" else "Total given (optional)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
        }
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        val renames = name.trim().isNotEmpty() && name.trim() != account
        if (renames && sure == name.trim()) Text("Rename $account to ${name.trim()}? $named ${if (named == 1) "entry is" else "entries are"} changed.")
        Button({
            val to = name.trim()
            val minor = if (Regex("^0+([.,]0{1,2})?$").matches(amount.trim())) 0L else MoneyKit.parseAmount(amount)
            val all = if (lent && total.isNotBlank()) MoneyKit.parseAmount(total) else null
            when {
                to.isEmpty() -> error = "Enter a name."
                first != null && minor == null -> error = "Enter the opening amount, like 12.50."
                first != null && loan && party.isBlank() -> error = "Enter the lender."
                first != null && lent && total.isNotBlank() && all == null -> error = "Enter the total, like 12.50."
                to != account && sure != to -> sure = to
                else -> {
                    busy = true; error = ""
                    scope.launch {
                        val saved = withContext(Dispatchers.IO) { runCatching { editAccount(store, account, to, number, notes, if (first == null) null else RenameKit.Opening(minor!!, day - was, party, all, purpose)) } }
                        busy = false
                        saved.fold({ if (it) done(to) else error = "An account with this name exists." }, { error = "It could not be saved. Nothing was changed." })
                    }
                }
            }
        }, enabled = filled && !busy) { Text(if (busy) "Saving…" else if (renames && sure == name.trim()) "Rename" else "Save") }
    }
}
