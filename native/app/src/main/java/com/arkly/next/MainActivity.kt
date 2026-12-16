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
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

// Stage 0: trial shell with sample data. Nothing is stored or read.
private val Kinds = listOf("Notes", "Voice", "Money", "Reminders", "Locations")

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
        darkColorScheme(primary = Color(0xFF8B7CF6), background = Color(0xFF0F0D1C), surface = Color(0xFF0F0D1C), surfaceVariant = Color(0xFF181530))
    else
        lightColorScheme(primary = Color(0xFF6C5CE7), background = Color(0xFFF4F2FB), surface = Color(0xFFF4F2FB), surfaceVariant = Color.White)
    MaterialTheme(colorScheme = colors, content = content)
}

// Page: "" is Home, "Notes" a list, "Notes/12" an entry.
@Composable
private fun App() {
    var page by rememberSaveable { mutableStateOf("") }
    val depth = { p: String -> if (p.isEmpty()) 0 else if ('/' in p) 2 else 1 }
    val up = { page = if ('/' in page) page.substringBefore('/') else "" }
    val density = LocalDensity.current
    BackHandler(page.isNotEmpty(), up)
    Surface(Modifier.fillMaxSize()) {
        AnimatedContent(page, Modifier.safeDrawingPadding(), transitionSpec = { pageMotion(depth(targetState) > depth(initialState), density) }, label = "page") { p ->
            Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
                when (depth(p)) {
                    0 -> Home { page = it }
                    1 -> Listing(p, up) { page = "$p/$it" }
                    else -> Sample[p.substringAfter('/').toInt()].let { Title(it.title, up); Text(it.detail) }
                }
            }
        }
    }
}

@Composable
private fun Title(text: String, back: (() -> Unit)? = null) {
    Row(Modifier.padding(vertical = 12.dp)) {
        if (back != null) Text("←", Modifier.clickable(onClickLabel = "Back", onClick = back).padding(end = 16.dp), style = MaterialTheme.typography.headlineSmall)
        Text(text, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun Entry(title: String, detail: String, open: () -> Unit) {
    Card(open, Modifier.fillMaxWidth().padding(bottom = 8.dp), shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(MaterialTheme.colorScheme.surfaceVariant)) {
        Column(Modifier.padding(16.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(detail, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun Home(open: (String) -> Unit) {
    Title("Arkly")
    Kinds.forEach { kind -> Entry(kind, "${Sample.size / Kinds.size} sample entries") { open(kind) } }
}

@Composable
private fun Listing(kind: String, back: () -> Unit, open: (Int) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    val shown = remember(kind, query) { Sample.filter { it.kind == kind && it.title.contains(query.trim(), ignoreCase = true) } }
    Title(kind, back)
    OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth().padding(bottom = 12.dp), placeholder = { Text("Search") }, singleLine = true, shape = RoundedCornerShape(16.dp))
    LazyColumn(state = rememberLazyListState()) {
        items(shown, key = { it.id }) { Entry(it.title, it.detail) { open(it.id) } }
    }
}
