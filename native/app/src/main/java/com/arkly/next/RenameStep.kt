@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.arkly.next.store.BulkName
import com.arkly.next.store.Store
import com.arkly.next.store.rename
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A step over a list, which stays composed underneath: the selection and the scroll are as they were on the way back. */
@Composable
fun OverStep(open: Boolean, step: @Composable () -> Unit, page: @Composable ColumnScope.() -> Unit) {
    val density = LocalDensity.current
    val focus = LocalFocusManager.current
    LaunchedEffect(open) { if (open) focus.clearFocus() }
    val alpha by animateFloatAsState(if (open) 0f else 1f, tween(if (open) 130 else 300, if (open) 0 else 110), label = "over")
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().graphicsLayer { this.alpha = alpha }, content = page)
        AnimatedVisibility(open, enter = pageMotion(true, density).targetContentEnter, exit = pageMotion(false, density).initialContentExit) {
            Surface(Modifier.fillMaxSize()) { step() }
        }
    }
}

/** New names for the chosen entries: one gets a Name field; several are numbered, added to or searched (src/js/bulkrename.js; Decision 971). */
@Composable
fun RenameForm(store: Store, items: List<Item>, close: () -> Unit, done: () -> Unit) {
    val scope = rememberCoroutineScope()
    val one = items.size == 1
    // The stored name, not the row's text. One captured a moment ago has only its row's text until the list reloads.
    val stored = { item: Item -> item.label.ifEmpty { item.title } }
    var name by rememberSaveable { mutableStateOf(if (one) stored(items[0]) else "") }
    var mode by rememberSaveable { mutableStateOf("number") }
    var start by rememberSaveable { mutableStateOf("1") }
    var digits by rememberSaveable { mutableIntStateOf(0) }
    var joiner by rememberSaveable { mutableStateOf(" ") }
    var before by rememberSaveable { mutableStateOf(false) }
    var byName by rememberSaveable { mutableStateOf(false) }
    var prefix by rememberSaveable { mutableStateOf("") }
    var suffix by rememberSaveable { mutableStateOf("") }
    var find by rememberSaveable { mutableStateOf("") }
    var swap by rememberSaveable { mutableStateOf("") }
    var matchCase by rememberSaveable { mutableStateOf(false) }
    var letters by rememberSaveable { mutableStateOf("keep") }
    var busy by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var asking by remember { mutableStateOf(false) }

    val old = items.map { it.key to stored(it) }
    val plan = if (one) emptyList() else BulkName.plan(old, BulkName.Rule(mode, name, start, digits, joiner, before, byName, prefix, suffix, find, swap, matchCase, letters))
    val changed = plan.filter { it.new != it.old }
    val single = name.trim()
    val bad = plan.firstOrNull { it.problem.isNotEmpty() }
    val problem = when {
        one -> null
        mode == "number" && name.isBlank() -> "Type a name for the numbered items."
        bad != null -> "“${bad.old}” would get a name that is ${if (bad.problem == "empty") "empty" else "too long"}."
        changed.isEmpty() -> "No name would change yet."
        else -> null
    }
    // Back asks once something was typed (Decision 901).
    val dirty = if (one) name != stored(items[0]) else listOf(name, prefix, suffix, find, swap).any { it.isNotEmpty() } || start != "1"
    val leave: () -> Unit = { if (dirty) asking = true else close() }
    BackHandler { if (asking) asking = false else if (!busy) leave() }

    fun go() {
        busy = true
        failed = false
        val names = if (one) listOf(items[0].key to single) else changed.map { it.id to it.new }
        scope.launch {
            val ok = withContext(Dispatchers.IO) { runCatching { store.rename(names) }.isSuccess }
            busy = false
            if (ok) done() else failed = true
        }
    }

    LeaveStep(if (asking) Unsaved(true, "Leave without saving?", "What you typed here will be lost.", "Discard", close) else null, { asking = false }, close) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Title(if (one) "Rename" else "Rename ${items.size} items", leave)
            val words = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences)
            @Composable
            fun field(value: String, label: String, set: (String) -> Unit, options: KeyboardOptions = KeyboardOptions.Default) =
                OutlinedTextField(value, set, Modifier.fillMaxWidth(), label = { Text(label) }, singleLine = true, keyboardOptions = options)
            if (one) field(name, "Name", { name = it.take(BulkName.MAX) }, words) else {
                Choice(null, listOf("number" to "Number", "text" to "Add text", "replace" to "Find & replace"), mode) { mode = it }
                when (mode) {
                    "number" -> {
                        field(name, "Name", { name = it.take(BulkName.MAX) }, words)
                        field(start, "Start at", { v -> start = v.filter { it in '0'..'9' }.take(6) }, KeyboardOptions(keyboardType = KeyboardType.Number))
                        Choice("Digits", listOf("0" to "Auto", "2" to "2", "3" to "3", "4" to "4"), "$digits") { digits = it.toInt() }
                        Choice("Number goes", listOf("after" to "After the name", "before" to "Before the name"), if (before) "before" else "after") { before = it == "before" }
                        Choice("Joined by", listOf(" " to "Space", "_" to "Underscore _", "-" to "Dash -", "" to "Nothing"), joiner) { joiner = it }
                        Choice("Order", listOf("listed" to "As listed", "name" to "By current name, A to Z"), if (byName) "name" else "listed") { byName = it == "name" }
                    }
                    "text" -> {
                        field(prefix, "Add before the name", { prefix = it.take(BulkName.MAX) })
                        field(suffix, "Add after the name", { suffix = it.take(BulkName.MAX) })
                    }
                    else -> {
                        field(find, "Find", { find = it.take(BulkName.MAX) })
                        field(swap, "Replace with", { swap = it.take(BulkName.MAX) })
                        Text("Leave it empty to remove the found text.", style = MaterialTheme.typography.bodySmall)
                        FilterChip(matchCase, { matchCase = !matchCase }, { Text("Match upper and lower case") })
                    }
                }
                Choice("Letters", listOf("keep" to "Keep as they are", "lower" to "all lowercase", "upper" to "ALL UPPERCASE", "title" to "Title Case"), letters) { letters = it }
                Text("Preview", style = MaterialTheme.typography.titleMedium)
                (changed.ifEmpty { plan }).take(5).forEach {
                    Column {
                        Text(it.old, maxLines = 1, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(it.new.ifEmpty { "(empty)" }, maxLines = 2)
                    }
                }
                val more = (changed.ifEmpty { plan }).size - 5
                if (more > 0) Text("and $more more", style = MaterialTheme.typography.bodySmall)
                if (problem != null) Text(problem, color = MaterialTheme.colorScheme.error)
                else Text("This cannot be undone. The new names replace the old ones; the old names are not kept.", style = MaterialTheme.typography.bodySmall)
            }
            if (failed) Text("No name was changed. Try again.", color = MaterialTheme.colorScheme.error)
            val count = changed.size
            Button(::go, Modifier.fillMaxWidth().heightIn(min = 52.dp), enabled = !busy && if (one) single.isNotEmpty() && single != stored(items[0]) else problem == null) {
                Text(if (busy) "Renaming…" else if (one) "Rename" else "Rename $count ${if (count == 1) "item" else "items"}")
            }
        }
    }
}

@Composable
private fun Choice(heading: String?, options: List<Pair<String, String>>, chosen: String, pick: (String) -> Unit) {
    Column {
        if (heading != null) Text(heading, style = MaterialTheme.typography.bodyMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            options.forEach { (id, label) -> FilterChip(chosen == id, { pick(id) }, { Text(label) }) }
        }
    }
}
