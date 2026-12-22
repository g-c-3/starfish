package com.arkly.next

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.arkly.next.store.*
import java.text.DateFormat
import java.util.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

// Match an account to its statement (Decision 882; src/js/accountbook.js openMatchDialog). Ticks are not saved.
@Composable
fun MatchPage(store: Store, account: String, done: () -> Unit) {
    var days by rememberSaveable { mutableIntStateOf(0) } // the statement's day, from today
    var typed by rememberSaveable { mutableStateOf("") }
    var off by remember { mutableStateOf(setOf<Int>()) } // lines not on the statement
    var book by remember { mutableStateOf<Pair<CurrencyKit.Group, List<LedgerKit.Line>>?>(null) }
    LaunchedEffect(account) {
        book = withContext(Dispatchers.IO) {
            runCatching { CurrencyKit.bookOf(moneyDetails(store), BalanceKit.key(account), DefaultCurrency.symbol).let { it to LedgerKit.lines(it.items, BalanceKit.key(account)) } }.getOrNull()
        }
    }
    val (g, all) = book ?: return
    val end = BalanceKit.startOfDay(Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, days + 1) }.timeInMillis)
    val lines = all.filter { it.at < end }
    val close = lines.lastOrNull()?.balance ?: 0L
    val owed = BalanceKit.isOwed(BalanceKit.accountsOf(g.items)[BalanceKit.key(account)]?.type.orEmpty())
    val text = typed.trim()
    val value = text.removePrefix("-").let { if (Regex("^0+([.,]0{1,2})?$").matches(it)) 0L else MoneyKit.parseAmount(it) }?.let { if (text.startsWith("-")) -it else it }
    val match = value?.let { LedgerKit.matchUp(lines, close, it, off) }
    fun show(v: Long) = amountIn(v, g.symbol)
    fun signed(v: Long) = (if (v > 0) "+" else "") + show(v)
    fun day(at: Long) = DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(at))

    LazyColumn(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        item {
            Text(account, style = MaterialTheme.typography.titleMedium)
            Text("Statement day", style = MaterialTheme.typography.labelMedium)
            DayStepper(days, -3650, DateFormat.MEDIUM, { days = minOf(0, it); off = emptySet() })
            OutlinedTextField(typed, { typed = it }, Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), label = { Text(if (owed) "Owed on the statement" else "Balance on the statement") })
            if (match != null) {
                Text("Cleared ${show(match.cleared)} · " + if (match.diff == 0L) "it matches" else "difference ${signed(match.diff)}", Modifier.padding(vertical = 8.dp), style = MaterialTheme.typography.titleSmall)
                if (match.hint.isNotEmpty()) Text("This closes it: " + match.hint.joinToString(", ") { i ->
                    val l = lines[i]
                    (if (i in off) "tick " else "untick ") + "${LedgerKit.describe(l).first} ${show(Math.abs(l.delta))} (${day(l.at)})"
                }, style = MaterialTheme.typography.bodySmall)
                if (match.diff != 0L) Button({
                    val at = minOf(System.currentTimeMillis(), end - 1)
                    saveCorrection(store, account, close, close + match.diff, "reconciled", "Matched to the statement of ${day(at)}", g.symbol.takeIf { it != DefaultCurrency.symbol }, at)
                    done()
                }) { Text("Add a correction of ${signed(match.diff)}") }
            }
        }
        itemsIndexed(lines) { i, l ->
            if (l.kind != "opening" && l.delta != 0L) Row(Modifier.fillMaxWidth().clickable { off = if (i in off) off - i else off + i }, verticalAlignment = Alignment.CenterVertically) {
                Checkbox(i !in off, null, Modifier.padding(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(LedgerKit.describe(l).first)
                    Text(day(l.at), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Text(signed(l.delta))
            }
        }
    }
}
