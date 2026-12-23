package com.arkly.next

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import com.arkly.next.store.Store
import com.arkly.next.store.editAccount
import com.arkly.next.store.moneyDetails
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** "Card number" for the two card types, "Account number" for the rest (src/js/accountbook.js). */
fun numberLabel(type: String) = if (type == "credit" || type == "prepaid") "Card number (optional)" else "Account number (optional)"

/** Name, number and notes of an account (Decision 897). A new name is asked for twice, with how many entries it changes. */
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
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(account) {
        val read = withContext(Dispatchers.IO) { runCatching { moneyDetails(store) } }.getOrNull()
        if (read == null) { error = "The account could not be read."; return@LaunchedEffect }
        val key = BalanceKit.key(account)
        val found = BalanceKit.accountsOf(read)[key]
        type = found?.type.orEmpty()
        named = read.count { com.arkly.next.store.RenameKit.renameIn(it, key, account) != null }
        if (!filled) {
            val latest = BalanceKit.latestDetails(read, account)
            number = latest?.let { if (it.isNull("number")) "" else it.optString("number") }.orEmpty()
            notes = latest?.let { if (it.isNull("notes")) "" else it.optString("notes") }.orEmpty()
            filled = true
        }
    }
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(name, { name = it.take(40); error = "" }, Modifier.fillMaxWidth(), label = { Text("Name") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
        OutlinedTextField(number, { number = it.take(40) }, Modifier.fillMaxWidth(), label = { Text(numberLabel(type)) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
        Text("Only the last three digits are shown elsewhere.", style = MaterialTheme.typography.bodySmall)
        OutlinedTextField(notes, { notes = it.take(200) }, Modifier.fillMaxWidth(), label = { Text("Notes (optional)") }, minLines = 2, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        val renames = name.trim().isNotEmpty() && name.trim() != account
        if (renames && sure == name.trim()) Text("Rename $account to ${name.trim()}? $named ${if (named == 1) "entry is" else "entries are"} changed.")
        Button({
            val to = name.trim()
            when {
                to.isEmpty() -> error = "Enter a name."
                to != account && sure != to -> sure = to
                else -> {
                    busy = true; error = ""
                    scope.launch {
                        val saved = withContext(Dispatchers.IO) { runCatching { editAccount(store, account, to, number, notes) } }
                        busy = false
                        saved.fold({ if (it) done(to) else error = "An account with this name exists." }, { error = "It could not be saved. Nothing was changed." })
                    }
                }
            }
        }, enabled = filled && !busy) { Text(if (busy) "Saving…" else if (renames && sure == name.trim()) "Rename" else "Save") }
    }
}
