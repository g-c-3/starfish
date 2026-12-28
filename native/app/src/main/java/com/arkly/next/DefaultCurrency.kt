@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import android.content.Context
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.arkly.next.store.CurrencyKit

/** The symbol for money with no currency of its own (Decisions 124, 874). Not converted, only relabelled. */
object DefaultCurrency {
    var symbol by mutableStateOf(CurrencyKit.DEFAULT_SYMBOL)
        private set

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences("money", Context.MODE_PRIVATE)

    fun load(context: Context) { symbol = CurrencyKit.cleanSymbol(prefs(context).getString("symbol", null)) }

    fun save(context: Context, to: String): Boolean = prefs(context).edit().putString("symbol", to).commit().also { if (it) symbol = to }
}

/** Money settings > Default currency: a common symbol, or any up to five characters; applied at once (src/js/moneysettings.js openCurrencyDialog). */
@Composable
fun DefaultCurrencySettings() {
    val context = LocalContext.current
    var typed by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    fun apply(text: String) {
        val s = text.trim()
        message = if (s.isEmpty() || CurrencyKit.cleanSymbol(s) != s) "Enter a symbol of up to five characters."
            else if (DefaultCurrency.save(context, s)) { typed = ""; "" } else "The currency could not be saved."
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Default currency · ${DefaultCurrency.symbol}", style = MaterialTheme.typography.titleMedium)
        CurrencyKit.SYMBOLS.chunked(5).forEach { line -> // every symbol in view, none behind a side scroll
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                line.forEach { s -> FilterChip(DefaultCurrency.symbol == s, { apply(s) }, { Text(s) }) }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(typed, { typed = it }, Modifier.weight(1f), singleLine = true, label = { Text("Another symbol") })
            OutlinedButton({ apply(typed) }) { Text("Use") }
        }
        if (message.isNotEmpty()) Text(message, color = MaterialTheme.colorScheme.error)
        Text("For money with no currency of its own. Amounts are not converted; accounts set to another currency keep it.", style = MaterialTheme.typography.bodySmall)
    }
}
