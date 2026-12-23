package com.arkly.next

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.TextButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.CountKit
import com.arkly.next.store.CurrencyKit
import com.arkly.next.store.countDefaults
import com.arkly.next.store.setCountDefault
import com.arkly.next.store.MoneyKit
import com.arkly.next.store.Store
import com.arkly.next.store.moneyDetails
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

// Money settings (Decisions 892 to 895; src/js/moneysettings.js): accounts by kind, closed accounts, Upcoming and the default currency.
private val KINDS = listOf("cash", "bank", "prepaid", "credit", "finance", "loan") // two to a row, as the current app

private class Listed(val account: BalanceKit.Account, val label: String, val symbol: String)

private class Accounts(val open: List<Listed>, val closed: List<BalanceKit.Account>, val soon: Int, val remembered: Int)

/** Each account once, with the balance of its own currency (Decision 770). Null while loading. */
@Composable
private fun accounts(store: Store, version: Int, tick: Int = 0): Result<Accounts>? {
    var found by remember { mutableStateOf<Result<Accounts>?>(null) }
    val fallback = DefaultCurrency.symbol
    LaunchedEffect(version, tick, fallback) {
        found = withContext(Dispatchers.IO) {
            runCatching {
                val all = moneyDetails(store)
                val result = BalanceKit.balances(all)
                Accounts(result.accounts.map { a ->
                    val book = CurrencyKit.bookOf(all, a.key, fallback)
                    Listed(BalanceKit.balances(book.items).accounts.firstOrNull { it.key == a.key } ?: a, BalanceKit.shownName(all, a.name), book.symbol)
                }, result.closed, MoneyKit.dueSoon(all, System.currentTimeMillis()), countDefaults(store).length())
            }
        }
    }
    return found
}

@Composable
private fun Card(open: () -> Unit, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Surface(open, modifier, shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) { content() }
}

@Composable
private fun Quiet(text: String) = Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
fun MoneySettingsPage(store: Store, version: Int, open: (String) -> Unit) {
    val found = accounts(store, version)
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (found?.isFailure == true) Text("The accounts could not be read.", color = MaterialTheme.colorScheme.error)
        val list = found?.getOrNull()?.open
        KINDS.chunked(2).forEach { pair ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                pair.forEach { type ->
                    Tile(BalanceKit.typeLabel(type), list?.let { l -> count(l.count { it.account.type == type }, "account", "accounts") }, Modifier.weight(1f)) { open(type) }
                }
            }
        }
        val all = found?.getOrNull()
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Tile("Closed accounts", all?.let { count(it.closed.size, "account", "accounts") }, Modifier.weight(1f)) { open("closed") }
            Tile("Upcoming", all?.let { if (it.soon == 0) "None in next 7 days" else "${it.soon} in next 7 days" }, Modifier.weight(1f)) { open("upcoming") }
        }
        Tile("Remembered choices", all?.let { count(it.remembered, "choice", "choices") }, Modifier.fillMaxWidth()) { open("remembered") }
        Card({ open("currency") }, Modifier.fillMaxWidth()) {
            Row(Modifier.padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Default currency", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.secondaryContainer, contentColor = MaterialTheme.colorScheme.onSecondaryContainer) {
                    Box(Modifier.widthIn(min = 44.dp).heightIn(min = 40.dp).padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                        Text(DefaultCurrency.symbol, style = MaterialTheme.typography.titleLarge)
                    }
                }
                Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, Modifier.padding(start = 8.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

private fun count(n: Int, one: String, many: String) = when (n) { 0 -> "None"; 1 -> "1 $one"; else -> "$n $many" }

/** A button of the settings: its name and what is in it; [under] is null while loading. */
@Composable
private fun Tile(name: String, under: String?, modifier: Modifier, open: () -> Unit) {
    Card(open, modifier) {
        Column(Modifier.padding(16.dp)) {
            Text(name, style = MaterialTheme.typography.titleMedium)
            Quiet(under ?: " ")
        }
    }
}

/** The choice of the default currency, on a page of its own. */
@Composable
fun CurrencyChoicePage() {
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) { DefaultCurrencySettings() }
}

@Composable
fun AccountKindPage(store: Store, version: Int, type: String, add: () -> Unit, account: (String) -> Unit) {
    val found = accounts(store, version)
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (found?.isFailure == true) Text("The accounts could not be read.", color = MaterialTheme.colorScheme.error)
        val list = found?.getOrNull()?.open?.filter { it.account.type == type }
        if (list?.isEmpty() == true) Text("No account of this kind yet.")
        list?.forEach { a ->
            Card({ account(a.account.name) }, Modifier.fillMaxWidth()) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(a.label, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(amountIn(a.account.balance, a.symbol) + if (BalanceKit.isOwed(type)) " owed" else "", style = MaterialTheme.typography.titleMedium)
                }
            }
        }
        FilledTonalButton(add) { Text("Add an account") }
    }
}

@Composable
fun ClosedPage(store: Store, version: Int, changed: () -> Unit) {
    var tick by remember { mutableIntStateOf(0) }
    val found = accounts(store, version, tick)
    Column(Modifier.verticalScroll(rememberScrollState())) {
        if (found?.isFailure == true) Text("The accounts could not be read.", color = MaterialTheme.colorScheme.error)
        val closed = found?.getOrNull()?.closed
        if (closed?.isEmpty() == true) Text("No closed accounts.")
        if (closed != null) ClosedAccounts(store, closed, tick) { tick++; changed() }
    }
}

/** Upcoming money not yet paid or received, each in its own currency; a tap edits it (Decision 735). */
@Composable
fun UpcomingPage(store: Store, version: Int, edit: (String) -> Unit) {
    var found by remember { mutableStateOf<Result<List<Pair<Long?, List<Pair<JSONObject, String>>>>>?>(null) }
    val fallback = DefaultCurrency.symbol
    LaunchedEffect(version, fallback) {
        found = withContext(Dispatchers.IO) {
            runCatching {
                val symbols = CurrencyKit.splitByCurrency(moneyDetails(store, ids = true), fallback).flatMap { g -> g.items.map { it to g.symbol } }
                val bySymbol = symbols.associate { (d, sym) -> d.optString("_id") to sym }
                MoneyKit.byMonth(symbols.map { it.first }.distinctBy { it.optString("_id") }).map { (month, list) -> month to list.map { it to bySymbol.getValue(it.optString("_id")) } }
            }
        }
    }
    val days = DateFormat.getDateInstance(DateFormat.MEDIUM)
    val months = SimpleDateFormat("MMMM yyyy", Locale.getDefault())
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (found?.isFailure == true) Text("The entries could not be read.", color = MaterialTheme.colorScheme.error)
        val list = found?.getOrNull()
        if (list?.isEmpty() == true) Text("Nothing is waiting to be paid or received.")
        list?.forEach { (month, entries) ->
            Text(if (month == null) "No date" else months.format(Date(month)), Modifier.padding(top = 8.dp, start = 4.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            entries.forEach { (d, sym) ->
                val kind = d.optString("kind")
                val name = MoneyKit.ALL.firstOrNull { it.first == kind }?.second ?: kind
                val due = d.optLong("due")
                val status = if (due == 0L) "" else (if (MoneyKit.status(d, System.currentTimeMillis()) == "overdue") "overdue since " else "due ") + days.format(Date(due))
                Card({ edit(d.optString("_id")) }, Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(d.optString("_label").ifEmpty { name }, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Quiet(listOf(name, status).filter { it.isNotEmpty() }.joinToString(", "))
                        }
                        Text(amountIn(d.optLong("amount"), sym), style = MaterialTheme.typography.titleMedium, color = if (kind == "toreceive") tint("Money") else MaterialTheme.colorScheme.onSurface)
                    }
                }
            }
        }
    }
}

private class Choice(val key: String, val name: String, val goes: String)

/** What "Count this toward" no longer asks, each with Clear (Decision 895). */
@Composable
fun RememberedPage(store: Store) {
    var found by remember { mutableStateOf<Result<List<Choice>>?>(null) }
    var tick by remember { mutableIntStateOf(0) }
    var failed by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(tick) {
        found = withContext(Dispatchers.IO) {
            runCatching {
                val all = moneyDetails(store)
                val defaults = countDefaults(store)
                defaults.keys().asSequence().toList().map { key ->
                    val rec = defaults.getJSONObject(key)
                    val account = if (rec.isNull("a")) "" else rec.optString("a")
                    val goes = if (account.isEmpty()) "Not counted" else "Counts toward ${BalanceKit.shownName(all, account)}" + if (rec.optInt("c") != 0) ", and Cash in hand moves" else ""
                    Choice(key, CountKit.label(key, all), goes)
                }.sortedBy { it.name.lowercase() }
            }
        }
    }
    fun clear(key: String?) {
        scope.launch {
            failed = withContext(Dispatchers.IO) { runCatching { setCountDefault(store, key, null) }.isFailure }
            tick++
        }
    }
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (found?.isFailure == true) Text("The choices could not be read.", color = MaterialTheme.colorScheme.error)
        if (failed) Text("It could not be cleared.", color = MaterialTheme.colorScheme.error)
        val list = found?.getOrNull()
        if (list?.isEmpty() == true) Text("Nothing is remembered. Tick Remember this choice when an entry asks what it counts toward.")
        list?.forEach { c ->
            Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
                Row(Modifier.padding(start = 16.dp, end = 8.dp, top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(c.name, style = MaterialTheme.typography.titleMedium)
                        Quiet(c.goes)
                    }
                    TextButton({ clear(c.key) }) { Text("Clear") }
                }
            }
        }
        if ((list?.size ?: 0) > 1) FilledTonalButton({ clear(null) }) { Text("Clear all") }
    }
}
