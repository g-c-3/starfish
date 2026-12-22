package com.arkly.next

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.CurrencyKit
import com.arkly.next.store.LedgerKit
import com.arkly.next.store.Store
import com.arkly.next.store.moneyDetails
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.DateFormat
import java.util.Date
import kotlin.math.abs

private class HistoryRow(val line: LedgerKit.Line, val symbol: String, val owed: Boolean)

/** An account's history, newest first, in every currency it has lines in (src/js/acchistory.js, Decisions 762, 877). */
@Composable
fun AccountHistory(store: Store, account: String, tick: Int) {
    var rows by remember { mutableStateOf<List<HistoryRow>?>(null) }
    var shown by rememberSaveable { mutableIntStateOf(100) }
    val fallback = DefaultCurrency.symbol
    LaunchedEffect(account, tick, fallback) {
        rows = withContext(Dispatchers.IO) {
            runCatching {
                val all = moneyDetails(store)
                val key = BalanceKit.key(account)
                val owed = BalanceKit.isOwed(BalanceKit.accountsOf(CurrencyKit.bookOf(all, key, fallback).items)[key]?.type.orEmpty())
                CurrencyKit.splitByCurrency(all, fallback).flatMap { g -> LedgerKit.lines(g.items, key).map { HistoryRow(it, g.symbol, owed) } }.sortedBy { it.line.at }.reversed()
            }.getOrNull()
        }
    }
    val list = rows ?: return
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("History", style = MaterialTheme.typography.titleMedium)
        if (list.isEmpty()) Text("Nothing yet.", style = MaterialTheme.typography.bodySmall)
        val dates = remember { DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT) }
        list.take(shown).forEach { r ->
            LineRow(r.line, r.symbol, r.owed, dates)
        }
        if (list.size > shown) TextButton({ shown += 100 }) { Text("Show more") }
    }
}

/** One history line; [balance] adds the figure after it, [extra] more words. */
@Composable
fun LineRow(line: LedgerKit.Line, symbol: String, owed: Boolean, dates: DateFormat, balance: String? = null, extra: String? = null) {
    val (title, more) = LedgerKit.describe(line)
    val delta = line.delta
    val into = delta != 0L && (if (owed) delta < 0 else delta > 0) // on a card or loan, money in pays what is owed
    val sign = if (delta == 0L) "" else if (delta > 0) "+" else "−"
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            Text((listOf(dates.format(Date(line.at))) + more + listOfNotNull(extra)).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(sign + amountIn(abs(delta), symbol), fontWeight = FontWeight.Bold, color = if (into) tint("Money") else MaterialTheme.colorScheme.onSurface)
            if (balance != null) Text(balance, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
