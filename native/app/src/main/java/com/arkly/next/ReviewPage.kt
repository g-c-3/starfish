package com.arkly.next

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.arkly.next.store.CountKit
import com.arkly.next.store.MoneyKit
import com.arkly.next.store.ReviewKit
import com.arkly.next.store.Store
import com.arkly.next.store.change
import com.arkly.next.store.moneyDetails
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date

/** The question on screen; a new one for each step, so the next slides in. */
private class Asking(val run: ReviewKit.Run, val part: ReviewKit.Part, val question: CountKit.Question)

// Entries with no account (Decision 899): tap one, say what it counts toward. Nothing is remembered.
@Composable
fun ReviewPage(store: Store, version: Int, changed: () -> Unit) {
    var book by remember { mutableStateOf<List<JSONObject>?>(null) }
    var rows by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var asking by remember { mutableStateOf<Asking?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val list = rememberLazyListState()
    LaunchedEffect(version) {
        val read = withContext(Dispatchers.IO) { runCatching { moneyDetails(store, ids = true).let { it to ReviewKit.unassigned(it) } }.getOrNull() }
        if (read == null) error = "The entries could not be read."
        book = read?.first
        rows = read?.second.orEmpty()
    }
    // Shows the next question, or saves once every part has an answer.
    fun advance(run: ReviewKit.Run) {
        val q = run.question
        if (q != null) { asking = Asking(run, run.part, q); return }
        if (run.result() == null) {
            // Nothing to write: "Don't count", or a Deposit or Withdrawal with no bank to choose.
            if (MoneyKit.isBank(run.entry.optString("kind")) && CountKit.choices(book.orEmpty()).banks.isEmpty()) error = "No bank account yet. Add one under Balance."
            asking = null
            return
        }
        saving = true
        scope.launch {
            val ok = withContext(Dispatchers.IO) {
                runCatching {
                    store.alone {
                        // Read again under the lock: only the chosen accounts are written over what is stored.
                        val id = run.entry.getString("_id")
                        run.result(JSONObject(store.get(id)!!.getString("money_json")))?.let { next -> store.change(id) { it.put("money_json", next.toString()) } }
                    }
                }
            }
            saving = false; asking = null
            ok.fold({ changed() }, { error = "It could not be saved. Nothing was changed." })
        }
    }
    BackHandler(asking != null) { if (!saving) asking = null }
    AnimatedContent(asking, transitionSpec = { pageMotion(targetState != null, density) }, label = "review") { a ->
        if (a != null) {
            key(a) {
                CountStep(a.question, a.run.entry.optString("kind"), a.part.method, amountIn(a.part.amount, symbolOf(a.run.entry)), book.orEmpty(), !saving,
                    { index, _ -> advance(a.run.pick(index)) }, { asking = null }, rememberable = false)
            }
        } else LazyColumn(Modifier.fillMaxSize(), list, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (error.isNotEmpty()) item { Text(error, color = MaterialTheme.colorScheme.error) }
            if (book != null && rows.isEmpty()) item { Text("Every entry counts toward an account.") }
            items(rows, key = { it.getString("_id") }) { d ->
                Surface({
                    error = ""
                    advance(ReviewKit.Run(d, CountKit.choices(book.orEmpty())).start())
                }, Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurface) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(d.optString("_label"), style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            val at = if (d.optLong("doneAt") != 0L) d.optLong("doneAt") else d.optLong("at")
                            Text(DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(at)), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Text(amountIn(d.optLong("amount"), symbolOf(d)), Modifier.padding(start = 8.dp), style = MaterialTheme.typography.titleMedium)
                    }
                }
            }
        }
    }
}

private fun symbolOf(d: JSONObject) = (if (d.isNull("cur")) "" else d.optString("cur")).ifEmpty { DefaultCurrency.symbol }
