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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.arkly.next.store.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The two optional map providers (current app, Decisions 345, 348). Nothing is asked of a provider from here. */
@Composable
fun MapProvidersPage(store: Store, done: () -> Unit) {
    val scope = rememberCoroutineScope()
    var template1 by rememberSaveable { mutableStateOf("") }
    var key1 by remember { mutableStateOf("") } // a key is not put in the saved screen state
    var template2 by rememberSaveable { mutableStateOf("") }
    var key2 by remember { mutableStateOf("") }
    var ready by remember { mutableStateOf(false) }
    var maps by remember { mutableStateOf(false) }
    var sure by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    LaunchedEffect(Unit) {
        withContext(Dispatchers.IO) { runCatching { store.providers() to store.hasSavedMaps() } }.onSuccess { (list, any) ->
            list.getOrNull(0)?.let { template1 = it.template; key1 = it.key }
            list.getOrNull(1)?.let { template2 = it.template; key2 = it.key }
            maps = any
            ready = true
        }.onFailure { message = "The providers could not be opened." }
    }
    FormGuard(template1, key1.hashCode(), template2, key2.hashCode(), ready = ready) // no key in the saved screen state
    fun act(work: () -> Unit, then: () -> Unit) {
        scope.launch {
            if (withContext(Dispatchers.IO) { runCatching(work).isSuccess }) then() else message = "That did not work."
        }
    }
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Used only when you tap Show map. The provider sees about where the place is. Keys and saved maps are not in a backup.", style = MaterialTheme.typography.bodySmall)
        ProviderFields(1, template1, { template1 = it }, key1, { key1 = it })
        ProviderFields(2, template2, { template2 = it }, key2, { key2 = it })
        if (message.isNotEmpty()) Text(message, color = MaterialTheme.colorScheme.error)
        Button({
            val saved = MapKit.arrange(MapKit.Provider(template1.trim(), key1.trim()), MapKit.Provider(template2.trim(), key2.trim()))
            if (saved.problem.isNotEmpty()) message = saved.problem else act({ store.saveProviders(saved) }, done)
        }, enabled = ready) { Text("Save") }
        OutlinedButton({
            if (sure != "remove") sure = "remove" else act({ store.removeProviders() }, done)
        }, enabled = ready) { Text(if (sure == "remove") "Tap again to remove both" else "Remove all providers") }
        OutlinedButton({
            if (sure != "maps") sure = "maps" else act({ store.deleteSavedMaps() }) { maps = false; sure = "" }
        }, enabled = maps) { Text(if (sure == "maps") "Tap again to delete all saved maps" else "Delete all saved maps") }
    }
}

@Composable
private fun ProviderFields(slot: Int, template: String, setTemplate: (String) -> Unit, key: String, setKey: (String) -> Unit) {
    val preset = MapKit.PRESETS.firstOrNull { it.template == template }
    Text(if (slot == 1) "Provider 1" else "Provider 2 (optional)", style = MaterialTheme.typography.titleMedium)
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MapKit.PRESETS.forEach { p -> FilterChip(preset === p, { setTemplate(p.template) }, { Text(p.name) }) }
    }
    if (preset != null) Text("Register at ${preset.site}. Key: ${preset.where}.", style = MaterialTheme.typography.bodySmall)
    OutlinedTextField(template, setTemplate, Modifier.fillMaxWidth(), label = { Text("Tile URL template") },
        placeholder = { Text("https://…/{z}/{x}/{y}.png?key={key}") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false))
    OutlinedTextField(key, setKey, Modifier.fillMaxWidth(), label = { Text("Key") }, singleLine = true,
        visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false))
}
