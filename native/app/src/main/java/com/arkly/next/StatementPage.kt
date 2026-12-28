@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.unit.dp
import com.arkly.next.store.*
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// Statement of a month, a year, chosen days or all time, each currency apart (Decisions 883 to 886, 888); saved or shared as a PDF (Decision 889).
// The figures are worked out off the screen's thread; Save and Share wait for those of the period shown (Decision 890).
@Composable
fun StatementPage(store: Store, version: Int) {
    var yearly by rememberSaveable { mutableStateOf(false) }
    var allTime by rememberSaveable { mutableStateOf(false) }
    val prefs = LocalContext.current.getSharedPreferences("money", Context.MODE_PRIVATE)
    var custom by rememberSaveable { mutableStateOf(false) }
    var from by rememberSaveable { mutableIntStateOf(-30) } // days from today
    var to by rememberSaveable { mutableIntStateOf(0) }
    var startMonth by remember { mutableIntStateOf(prefs.getInt("yearStart", 0)) } // the accounting year's first month
    var choosing by remember { mutableStateOf(false) }
    var back by rememberSaveable { mutableIntStateOf(0) } // months or years before this one
    var all by remember { mutableStateOf<List<CurrencyKit.Group>?>(null) }
    LaunchedEffect(version) {
        all = withContext(Dispatchers.IO) { runCatching { CurrencyKit.splitByCurrency(moneyDetails(store, notes = true), DefaultCurrency.symbol) }.getOrNull() }
    }
    val c = Calendar.getInstance().apply { set(Calendar.DAY_OF_MONTH, 1); add(if (yearly) Calendar.YEAR else Calendar.MONTH, -back) }
    val yearOf = Calendar.getInstance().let { it.get(Calendar.YEAR) - (if (it.get(Calendar.MONTH) < startMonth) 1 else 0) } - back
    fun dayAt(days: Int) = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, days) }.timeInMillis
    val range = when {
        custom -> StatementKit.between(dayAt(from), dayAt(to))
        allTime -> null
        yearly -> StatementKit.range(yearOf, null, startMonth)
        else -> StatementKit.range(c.get(Calendar.YEAR), c.get(Calendar.MONTH))
    }
    fun month(y: Int, m: Int) = SimpleDateFormat("MMM yyyy", Locale.getDefault()).format(GregorianCalendar(y, m, 1).time)
    // What the figures are made from; today is part of it, as overdue and "days from today" move with it.
    val asked = listOf(all, range, BalanceKit.startOfDay(System.currentTimeMillis()))
    var made by remember { mutableStateOf<Pair<List<Any?>, List<Pair<String, StatementKit.Model>>>?>(null) }
    LaunchedEffect(asked) {
        val groups = all ?: return@LaunchedEffect
        made = asked to withContext(Dispatchers.Default) {
            groups.map { it.symbol to StatementKit.build(it.items, range, System.currentTimeMillis()) }.filter { it.second.entries.isNotEmpty() || it.second.accounts.any { a -> a.count > 0 } }
        }
    }
    val shown = made?.second // the last figures stay on screen until the new ones are ready
    val ready = made?.first == asked
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var said by remember { mutableStateOf("") }
    var saveTo by rememberSaveable { mutableStateOf<String?>(null) }
    val days = DateFormat.getDateInstance(DateFormat.MEDIUM)
    val period = shown?.firstOrNull { it.second.entries.isNotEmpty() }?.second?.let { s -> when {
        !custom && !allTime && !yearly -> SimpleDateFormat("MMMM yyyy", Locale.getDefault()).format(c.time)
        !custom && !allTime && startMonth == 0 -> "$yearOf"
        !custom && !allTime -> "${month(yearOf, startMonth)} to ${month(yearOf + 1, startMonth - 1)}"
        else -> "${days.format(Date(s.range.first))} to ${days.format(Date(s.range.last))}"
    } }
    val parts = if (period == null) emptyList() else shown.orEmpty().filter { it.second.entries.isNotEmpty() }.let { list ->
        list.map { (sym, s) -> StatementDoc.Part(s, if (list.size > 1) "$period - $sym" else period) { amountIn(it, sym) } }
    }
    fun export(work: suspend () -> String) {
        busy = true; said = "Making the statement…"
        scope.launch {
            said = try { work() } catch (e: Exception) { "Could not make the statement: ${e.message}" }
            busy = false
        }
    }
    val saver = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")) { saveTo = it?.toString() }
    // Waits for the entries, so a save still finishes if Android rebuilt the app behind the file picker.
    LaunchedEffect(saveTo, ready && parts.isNotEmpty()) {
        val target = saveTo ?: return@LaunchedEffect
        if (!ready || parts.isEmpty()) return@LaunchedEffect
        val chosen = parts
        saveTo = null
        export { StatementPdf.save(context, Uri.parse(target), chosen); "Saved." }
    }
    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                FilterChip(!yearly && !allTime && !custom, { yearly = false; allTime = false; custom = false; back = 0 }, { Text("Month") })
                FilterChip(yearly && !allTime && !custom, { yearly = true; allTime = false; custom = false; back = 0 }, { Text("Year") })
                FilterChip(allTime && !custom, { allTime = true; custom = false }, { Text("All time") })
                FilterChip(custom, { custom = true }, { Text("Custom") })
            }
            if (custom) {
                Text("From", style = MaterialTheme.typography.labelMedium)
                DayStepper(from, -3650, DateFormat.MEDIUM, { from = it; if (to < it) to = it }) // From is never after To (Decision 887)
                Text("To", style = MaterialTheme.typography.labelMedium)
                DayStepper(to, -3650, DateFormat.MEDIUM, { to = it; if (from > it) from = it })
            }
            if (!allTime && !custom) Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton({ back++ }) { Text("‹ Earlier") }
                Text(when {
                    !yearly -> SimpleDateFormat("MMMM yyyy", Locale.getDefault()).format(c.time)
                    startMonth == 0 -> "$yearOf"
                    else -> "${month(yearOf, startMonth)} to ${month(yearOf + 1, startMonth - 1)}"
                }, Modifier.padding(horizontal = 8.dp), style = MaterialTheme.typography.titleMedium)
                TextButton({ back-- }) { Text("Later ›") }
            }
            if (yearly && !allTime && !custom) Box {
                TextButton({ choosing = true }) { Text("Year starts in ${SimpleDateFormat("MMMM", Locale.getDefault()).format(GregorianCalendar(2000, startMonth, 1).time)}") }
                DropdownMenu(choosing, { choosing = false }) {
                    for (m in 0..11) DropdownMenuItem({ Text(SimpleDateFormat("MMMM", Locale.getDefault()).format(GregorianCalendar(2000, m, 1).time)) }, {
                        startMonth = m; prefs.edit().putInt("yearStart", m).apply(); choosing = false; back = 0
                    })
                }
            }
            if (ready && shown?.isEmpty() == true) Text("No entries in this period.")
            if (parts.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                FilledTonalButton({ said = ""; saver.launch("Arkly statement $period.pdf") }, enabled = ready && !busy) { Text("Save PDF") }
                OutlinedButton({ val chosen = parts; export { StatementPdf.share(context, chosen, "Arkly statement $period.pdf"); "" } }, enabled = ready && !busy) { Text("Share PDF") }
            }
            if (said.isNotEmpty()) Text(said, style = MaterialTheme.typography.bodySmall)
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
                        if (s.accounts.isNotEmpty()) Text("Accounts", Modifier.padding(top = 8.dp), style = MaterialTheme.typography.labelMedium)
                        s.accounts.forEach {
                            Line(it.label, "${show(it.open)} → ${show(it.close)}")
                            if (it.count > 0) Text("in ${show(it.moneyIn)} · out ${show(it.moneyOut)}", style = MaterialTheme.typography.bodySmall)
                        }
                        val months = s.months.filter { it.count > 0 }
                        if (months.isNotEmpty()) Text("Month by month", Modifier.padding(top = 8.dp), style = MaterialTheme.typography.labelMedium)
                        months.forEach { Line(month(it.y, it.m), "in ${show(it.received)} · out ${show(it.spent)}") }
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
                    .replaceFirst(MoneyKit.formatPlain(d.optLong("amount")), show(d.optLong("amount"))) // with its currency
                Column(Modifier.padding(horizontal = 4.dp, vertical = 4.dp)) {
                    Text(text)
                    Text(DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(StatementKit.timeOf(d))), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            val dates = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT)
            if (s.repayments.isNotEmpty()) {
                item { Heading("Repayments · ${show(s.repayments.sumOf { it.amount })}") }
                items(s.repayments) { r ->
                    Column(Modifier.padding(horizontal = 4.dp, vertical = 4.dp)) {
                        Line("${r.type}: ${r.from} → ${r.to}", show(r.amount))
                        Text(dates.format(Date(r.at)), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            // One book per account, in the current app's order of kinds; each line with the balance after it.
            for (a in s.accounts.sortedBy { BOOKS.indexOf(it.type) }) {
                val owed = BalanceKit.isOwed(a.type)
                item {
                    Column {
                        Heading(a.label)
                        Line(if (owed) "Owed at the start" else "At the start", show(a.open))
                    }
                }
                items(a.lines) { l ->
                    val was = l.entry?.takeIf { l.kind == "adjust" && it.has("from") && it.has("to") }
                    LineRow(l, sym, owed, dates, show(l.balance), was?.let { "was ${show(it.optLong("from"))}, now ${show(it.optLong("to"))}" })
                }
                item { Line(if (owed) "Owed at the end" else "At the end", show(a.close)) }
            }
        }
    }
}

private val BOOKS = listOf("cash", "bank", "prepaid", "loan", "finance", "credit")

@Composable
private fun Heading(text: String) = Text(text, Modifier.padding(top = 12.dp), style = MaterialTheme.typography.titleMedium)

@Composable
private fun Line(name: String, value: String) = Row(Modifier.fillMaxWidth()) {
    Text(name, Modifier.weight(1f))
    Text(value)
}
