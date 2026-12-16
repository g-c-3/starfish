package com.arkly.next

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// Rule-based only: words that mark a reminder. The current app's full rules come in stage 2.
private val Remind = Regex("\\b(remind|tomorrow|tonight|at \\d{1,2}([:.]\\d{2})?\\s?([ap]m)?)\\b", RegexOption.IGNORE_CASE)

// Home: the date, what needs attention today, the five places, and capture within thumb reach (Decision 816).
@Composable
fun Home(items: List<Item>, open: (String) -> Unit, add: (String, String) -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    val kind = if (Remind.containsMatchIn(text)) "Reminders" else "Notes"
    val date = remember { Date() }
    Column(Modifier.fillMaxSize()) {
        LazyColumn(Modifier.weight(1f)) {
            item {
                Text(SimpleDateFormat("EEEE", Locale.getDefault()).format(date), Modifier.padding(top = 24.dp), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                Text(SimpleDateFormat("d MMMM", Locale.getDefault()).format(date), Modifier.padding(bottom = 24.dp), fontSize = 40.sp, lineHeight = 46.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1).sp)
                // The day thread: sample entries until stage 2 reads real due dates.
                Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.inverseSurface, modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(vertical = 12.dp)) {
                        Due("09:00", "Pay the electricity bill", "Sample reminder", tint("Reminders")) { open("Reminders") }
                        Due("13:30", "Ravi owes 450", "Sample money entry", tint("Money")) { open("Money") }
                        Due("18:00", "Pick up the parcel", "Sample location", tint("Locations")) { open("Locations") }
                    }
                }
                Row(Modifier.fillMaxWidth().padding(vertical = 24.dp), Arrangement.SpaceBetween) {
                    Kinds.forEach { Place(it) { open(it) } }
                }
                Text("Recent", Modifier.padding(bottom = 8.dp), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            }
            items(items.takeLast(8).reversed(), key = { it.id }) { Entry(it) { open("${it.kind}/${it.id}") } }
        }
        // Says where the text will go before it is added.
        if (text.isNotBlank()) Text("Goes to $kind", Modifier.padding(start = 20.dp, bottom = 4.dp), color = tint(kind), style = MaterialTheme.typography.labelLarge)
        Row(Modifier.padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            TextField(text, { text = it }, Modifier.weight(1f), placeholder = { Text("Capture something") }, shape = CircleShape, maxLines = 3,
                colors = TextFieldDefaults.colors(focusedIndicatorColor = androidx.compose.ui.graphics.Color.Transparent, unfocusedIndicatorColor = androidx.compose.ui.graphics.Color.Transparent))
            FilledIconButton({ add(kind, text.trim()); text = "" }, Modifier.padding(start = 8.dp).size(56.dp), enabled = text.isNotBlank()) { Icon(Icons.Rounded.Add, "Add") }
        }
    }
}

@Composable
private fun Due(time: String, title: String, note: String, color: androidx.compose.ui.graphics.Color, open: () -> Unit) {
    Surface(onClick = open, color = androidx.compose.ui.graphics.Color.Transparent) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(time, Modifier.width(56.dp), style = MaterialTheme.typography.titleSmall)
            Box(Modifier.width(4.dp).fillMaxHeight().background(color, CircleShape))
            Column(Modifier.padding(start = 16.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(note, style = MaterialTheme.typography.bodySmall)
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
