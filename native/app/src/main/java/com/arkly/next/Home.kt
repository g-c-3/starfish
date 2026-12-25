package com.arkly.next

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// Rule-based only: words that mark a reminder. The current app's full rules come in stage 2.
private val Remind = Regex("\\b(remind|tomorrow|tonight|at \\d{1,2}([.:]\\d{2})?\\s?([ap]m)?)\\b", RegexOption.IGNORE_CASE)

// Home: the date, what needs attention today, the five places, and capture within thumb reach (Decision 816).
@Composable
fun Home(items: List<Item>, open: (String) -> Unit, add: (String, String) -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    val kind = if (Remind.containsMatchIn(text)) "Reminders" else "Notes"
    val date = remember { Date() }
    val dayStart = remember { java.util.Calendar.getInstance().apply { set(java.util.Calendar.HOUR_OF_DAY, 0); set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0) }.timeInMillis }
    // A reminder counts from today on; an open To pay or To receive counts too once overdue.
    val today = remember(items.toList()) { items.filter { it.due > 0 && it.due < dayStart + 86_400_000L && (it.kind == "Money" || it.due >= dayStart) }.sortedBy { it.due } }
    // The screen itself never scrolls (Decision 913): the date, the places and capture keep their place, and Today and Recent
    // have a fixed share of the rest and scroll inside it.
    val header = @Composable {
        Row(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            // Size and colour carry the order, so it holds with the phone's Bold text on.
            Column(Modifier.weight(1f)) {
                Text(SimpleDateFormat("EEEE", Locale.getDefault()).format(date), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                Text(SimpleDateFormat("d MMM", Locale.getDefault()).format(date), fontFamily = FontFamily.Serif, fontSize = 36.sp, lineHeight = 42.sp, fontWeight = FontWeight.Bold, maxLines = 1)
            }
            IconButton({ open("Search") }) { Icon(Icons.Rounded.Search, "Search") }
            IconButton({ open("Safe") }) { Icon(Icons.Rounded.Lock, "Safe") }
            IconButton({ open("Settings") }) { Icon(Icons.Rounded.Settings, "Settings") }
        }
    }
    // The day thread: what is due today, from the stored entries (Decision 848).
    val todayBox = @Composable { place: Modifier ->
        Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.inverseSurface, modifier = place.fillMaxWidth()) {
            Column(Modifier.padding(vertical = 8.dp)) {
                Text("Today", Modifier.padding(horizontal = 20.dp, vertical = 6.dp), fontSize = 22.sp, fontFamily = FontFamily.Serif, color = androidx.compose.ui.graphics.Color(0xFFD9B871))
                LazyColumn(Modifier.fillMaxSize()) {
                    if (today.isEmpty()) item { Text("Nothing due today.", Modifier.padding(horizontal = 20.dp, vertical = 10.dp), color = LocalContentColor.current.copy(alpha = 0.65f)) }
                    items(today) { t ->
                        val money = t.kind == "Money"
                        Due(
                            if (money) (if (t.due < dayStart) SimpleDateFormat("d MMM", Locale.getDefault()).format(Date(t.due)) else "Due") else java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT).format(Date(t.due)),
                            t.title, if (!money) "Reminder" else if (t.due < dayStart) "Overdue" else "Due today", tint(t.kind),
                        ) { open("${t.kind}/${t.id}") }
                    }
                }
            }
        }
    }
    val places = @Composable {
        Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), Arrangement.SpaceBetween) {
            Kinds.forEach { Place(it) { open(it) } }
        }
    }
    // One panel of slim rows, newest first.
    val recentBox = @Composable { place: Modifier ->
        val recent = items.takeLast(50).reversed()
        Column(place) {
            Text("Recent", Modifier.padding(bottom = 8.dp), style = MaterialTheme.typography.titleLarge, fontFamily = FontFamily.Serif)
            Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceVariant, modifier = Modifier.fillMaxWidth().weight(1f)) {
                LazyColumn(Modifier.fillMaxSize()) {
                    itemsIndexed(recent) { i, it ->
                        if (i > 0) HorizontalDivider(Modifier.padding(start = 56.dp, end = 16.dp), color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f))
                        Surface({ open("${it.kind}/${it.id}") }, color = androidx.compose.ui.graphics.Color.Transparent) {
                            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(icon(it.kind), it.kind, Modifier.size(22.dp), tint = tint(it.kind))
                                Text(it.title, Modifier.padding(start = 18.dp), color = MaterialTheme.colorScheme.onSurface, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }
        }
    }
    Column(Modifier.fillMaxSize()) {
        BoxWithConstraints(Modifier.weight(1f).padding(bottom = 8.dp)) {
            // A phone held sideways has no height for one column: the two boxes stand side by side.
            if (maxWidth >= 600.dp && maxHeight < 500.dp) Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(Modifier.weight(1f)) { header(); todayBox(Modifier.weight(1f)) }
                Column(Modifier.weight(1f)) { places(); recentBox(Modifier.weight(1f)) }
            } else Column(Modifier.fillMaxSize()) {
                header()
                todayBox(Modifier.weight(0.45f))
                places()
                recentBox(Modifier.weight(0.55f))
            }
        }
        // Says where the text will go before it is added.
        if (text.isNotBlank()) Text("Goes to $kind", Modifier.padding(start = 20.dp, bottom = 4.dp), color = tint(kind), style = MaterialTheme.typography.labelLarge)
        Row(Modifier.padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            TextField(text, { text = it }, Modifier.weight(1f), placeholder = { Text("Capture something") }, shape = CircleShape, maxLines = 3,
                colors = TextFieldDefaults.colors(focusedContainerColor = MaterialTheme.colorScheme.surfaceVariant, unfocusedContainerColor = MaterialTheme.colorScheme.surfaceVariant, focusedIndicatorColor = androidx.compose.ui.graphics.Color.Transparent, unfocusedIndicatorColor = androidx.compose.ui.graphics.Color.Transparent))
            FilledIconButton({ add(kind, text.trim()); text = "" }, Modifier.padding(start = 8.dp).size(56.dp), enabled = text.isNotBlank(),
                colors = IconButtonDefaults.filledIconButtonColors(disabledContainerColor = MaterialTheme.colorScheme.surfaceVariant, disabledContentColor = MaterialTheme.colorScheme.primary)) { Icon(Icons.Rounded.Add, "Add") }
        }
    }
}

@Composable
private fun Due(time: String, title: String, note: String, color: androidx.compose.ui.graphics.Color, open: () -> Unit) {
    Surface(onClick = open, color = androidx.compose.ui.graphics.Color.Transparent) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(time, Modifier.width(64.dp), style = MaterialTheme.typography.titleSmall)
            Box(Modifier.width(4.dp).fillMaxHeight().background(color, CircleShape))
            Column(Modifier.padding(start = 16.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(note, style = MaterialTheme.typography.bodySmall, color = LocalContentColor.current.copy(alpha = 0.65f))
            }
        }
    }
}

@Composable
private fun Place(kind: String, open: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        FilledTonalIconButton(open, Modifier.size(56.dp), shape = RoundedCornerShape(20.dp),
            colors = IconButtonDefaults.filledTonalIconButtonColors(tint(kind).copy(alpha = 0.16f), tint(kind))) { Icon(icon(kind), kind) }
        Text(kind, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.labelSmall)
    }
}
