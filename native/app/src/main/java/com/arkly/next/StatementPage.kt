package com.arkly.next

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.arkly.next.store.*
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

// Statement of a month or a year, each currency apart (Decision 883).
@Composable
fun StatementPage(store: Store, version: Int) {
    var yearly by rememberSaveable { mutableStateOf(false) }
    var back by rememberSaveable { mutableIntStateOf(0) } // months or years before this one
    var all by remember { mutableStateOf<List<CurrencyKit.Group>?>(null) }
    LaunchedEffect(version) {
        all = withContext(Dispatchers.IO) { runCatching { CurrencyKit.splitByCurrency(moneyDetails(store), DefaultCurrency.symbol) }.getOrNull() }
    }
    val c = Calendar.getInstance().apply { set(Calendar.DAY_OF_MONTH, 1); add(if (yearly) Calendar.YEAR else Calendar.MONTH, -back) }
    val range = StatementKit.range(c.get(Calendar.YEAR), if (yearly) null else c.get(Calendar.MONTH))
    val shown = all?.map { it.symbol to StatementKit.build(it.items, range, System.currentTimeMillis()) }?.filter { it.second.entries.isNotEmpty() }
    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(!yearly, { yearly = false; back = 0 }, { Text("Month") })
                FilterChip(yearly, { yearly = true; back = 0 }, { Text("Year") })
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton({ back++ }) { Text("‹ Earlier") }
                Text(SimpleDateFormat(if (yearly) "yyyy" else "MMMM yyyy", Locale.getDefault()).format(c.time), Modifier.padding(horizontal = 8.dp), style = MaterialTheme.typography.titleMedium)
                TextButton({ back-- }) { Text("Later ›") }
            }
            if (shown?.isEmpty() == true) Text("No entries in this period.")
        }
        for ((sym, s) in shown.orEmpty()) {
            fun show(v: Long) = amountIn(v, sym)
            item {
                Surface(Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surfaceVariant) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Line("Received", show(s.received)); Line("Spent", show(s.spent)); Line("Net", show(s.received - s.spent))
                        if (s.deposits != 0L || s.withdrawals != 0L) { Line("Deposits", show(s.deposits)); Line("Withdrawals", show(s.withdrawals)) }
                        for ((name, d) in listOf("To pay" to s.toPay, "To receive" to s.toReceive)) if (d.total != 0L) {
                            Line(name, show(d.total))
                            Text("open ${show(d.open)} · overdue ${show(d.overdue)} · done ${show(d.done)}", style = MaterialTheme.typography.bodySmall)
                        }
                        for ((head, rows) in listOf("Categories" to s.tags, "Spent by" to s.spentBy, "Received by" to s.receivedBy)) if (rows.isNotEmpty()) {
                            Text(head, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.labelMedium)
                            rows.forEach { Line(it.first, show(it.second)) }
                        }
                    }
                }
            }
            items(s.entries) { d ->
                val kind = d.optString("kind")
                val text = MoneyKit.summary(kind, d.optLong("amount"), d.optString("person"), d.optString("category"), d.optString("via"), d.optString("link"))
                Column(Modifier.padding(horizontal = 4.dp, vertical = 4.dp)) {
                    Text(text)
                    Text(DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(StatementKit.timeOf(d))), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

@Composable
private fun Line(name: String, value: String) = Row(Modifier.fillMaxWidth()) {
    Text(name, Modifier.weight(1f))
    Text(value)
}
