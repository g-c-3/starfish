package com.arkly.next

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.Place
import androidx.compose.material3.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

// Stage 0: trial shell with sample data. Nothing is stored or read.
val Kinds = listOf("Notes", "Voice", "Money", "Reminders", "Locations")

data class Item(val id: Int, val kind: String, val title: String, val detail: String)

private val Sample = List(5000) { i ->
    val kind = Kinds[i % Kinds.size]
    Item(i, kind, "Sample ${kind.lowercase()} entry ${i + 1}", "Made up for the trial. Scroll, search and open it.")
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent { ArklyTheme { App() } }
    }
}

@Composable
private fun ArklyTheme(content: @Composable () -> Unit) {
    val colors = if (isSystemInDarkTheme())
        darkColorScheme(primary = Color(0xFF8B7CF6), background = Color(0xFF100E1F), surface = Color(0xFF100E1F), surfaceVariant = Color(0xFF1B1833), onSurfaceVariant = Color(0xFFA9A4C4), inverseSurface = Color(0xFF302864), inverseOnSurface = Color.White)
    else
        lightColorScheme(primary = Color(0xFF6C5CE7), background = Color(0xFFF6F5FB), surface = Color(0xFFF6F5FB), surfaceVariant = Color.White, onSurfaceVariant = Color(0xFF66627A), inverseSurface = Color(0xFF1C1838), inverseOnSurface = Color.White)
    MaterialTheme(colorScheme = colors, content = content)
}

// Page: "" is Home, "Notes" a list, "Notes/12" an entry.
@Composable
private fun App() {
    var page by rememberSaveable { mutableStateOf("") }
    val depth = { p: String -> if (p.isEmpty()) 0 else if ('/' in p) 2 else 1 }
    val up = { page = if ('/' in page) page.substringBefore('/') else "" }
    val density = LocalDensity.current
    val all = remember { mutableStateListOf<Item>().apply { addAll(Sample) } } // memory only
    BackHandler(page.isNotEmpty(), up)
    Surface(Modifier.fillMaxSize()) {
        AnimatedContent(page, Modifier.safeDrawingPadding(), transitionSpec = { pageMotion(depth(targetState) > depth(initialState), density) }, label = "page") { p ->
            Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
                when (depth(p)) {
                    0 -> Home(all, { page = it }) { kind, text -> all.add(Item(all.size, kind, text, "Added in the trial, not stored")) }
                    1 -> when (p) {
                        "Safe" -> { Title(p, up); Text("Your private space, with its own password. It comes in stage 3.") }
                        "Settings" -> { Title(p, up); Text("Settings come with the stages they belong to.") }
                        else -> Listing(all, p, up) { page = "$p/$it" }
                    }
                    else -> all.getOrNull(p.substringAfter('/').toInt()).let { Title(it?.title ?: "Gone", up); Text(it?.detail ?: "Trial entries are not stored.") }
                }
            }
        }
    }
}

@Composable
private fun Title(text: String, back: (() -> Unit)? = null) {
    Row(Modifier.padding(vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        if (back != null) Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Back", Modifier.clickable(onClick = back).padding(end = 16.dp).size(32.dp))
        Text(text, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
    }
}

fun tint(kind: String) = Color(when (kind) { "Notes" -> 0xFF7C6CF0; "Voice" -> 0xFFD9569B; "Money" -> 0xFF1FA37A; "Reminders" -> 0xFFD9911F; else -> 0xFF2F8FD6 })

fun icon(kind: String) = when (kind) { "Notes" -> Icons.Rounded.Description; "Voice" -> Icons.Rounded.Mic; "Money" -> Icons.Rounded.Payments; "Reminders" -> Icons.Rounded.Notifications; else -> Icons.Rounded.Place }

@Composable
fun Entry(item: Item, open: () -> Unit) {
    Surface(open, Modifier.fillMaxWidth().padding(bottom = 8.dp), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon(item.kind), null, tint = tint(item.kind))
            Column(Modifier.padding(start = 16.dp)) {
                Text(item.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(item.detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
private fun Listing(all: List<Item>, kind: String, back: () -> Unit, open: (Int) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    val shown = remember(kind, query, all.size) { all.filter { (kind == "Search" || it.kind == kind) && it.title.contains(query.trim(), ignoreCase = true) } }
    Title(kind, back)
    OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth().padding(bottom = 12.dp), placeholder = { Text("Search") }, singleLine = true, shape = RoundedCornerShape(16.dp))
    LazyColumn(state = rememberLazyListState()) {
        items(shown, key = { it.id }) { Entry(it) { open(it.id) } }
    }
}
