package com.arkly.next

import androidx.compose.ui.draw.clip
import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.arkly.next.store.NoteStyleKit
import com.arkly.next.store.ReminderTabKit
import kotlin.math.roundToInt

// A card's shape and letters for 1 to 5 to a row, as the current app sizes them (src/css/style.css, Decision 415).
private class Card(val ratio: Float, val pad: Int, val corner: Int, val gap: Int, val name: Float, val words: Float, val names: Int)

private val CARDS = listOf(
    Card(0f, 16, 16, 10, 15.5f, 12.5f, 1),
    Card(1f / 1.05f, 12, 16, 10, 14f, 11.5f, 2),
    Card(1f / 1.18f, 9, 14, 8, 12.5f, 10f, 2),
    Card(1f / 1.3f, 7, 12, 6, 11f, 8.5f, 3),
    Card(1f / 1.4f, 6, 10, 5, 9.5f, 7.5f, 4),
)

/** Notes as cards: the name and the start of the text. Two fingers set how many stand in a row, 1 to 5, kept (Decision 415). */
@Composable
fun NoteGrid(shown: List<Item>, none: String, open: (Item) -> Unit) {
    val prefs = LocalContext.current.getSharedPreferences("note", Context.MODE_PRIVATE)
    var cols by remember { mutableIntStateOf(prefs.getInt("cols", 2).coerceIn(1, 5)) }
    val card = CARDS[cols - 1]
    val state = rememberLazyGridState()
    LaunchedEffect(shown.firstOrNull()?.id) { if (state.firstVisibleItemIndex <= cols + 2) state.scrollToItem(0) }
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val pens = notePens(dark)
    // Fingers are read before the cards and the scroll: with two down, nothing is a tap or a drag until all are up.
    val pinch = Modifier.pointerInput(Unit) {
        awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            var apart = 0f
            var was = cols
            var two = false
            do {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                val down = event.changes.filter { it.pressed }
                if (down.size >= 2) {
                    two = true
                    val now = (down[0].position - down[1].position).getDistance()
                    if (apart == 0f) { if (now > 10.dp.toPx()) { apart = now; was = cols } }
                    else if (now > 0f) cols = (was * apart / now).roundToInt().coerceIn(1, 5)
                } else apart = 0f
                if (two) event.changes.forEach { it.consume() }
            } while (event.changes.any { it.pressed })
            if (two) prefs.edit().putInt("cols", cols).apply()
        }
    }
    LazyVerticalGrid(
        GridCells.Fixed(cols), Modifier.fillMaxSize().then(pinch), state,
        horizontalArrangement = Arrangement.spacedBy(card.gap.dp), verticalArrangement = Arrangement.spacedBy(card.gap.dp),
    ) {
        if (shown.isEmpty()) item(span = { GridItemSpan(maxLineSpan) }) { Text(none, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        val now = System.currentTimeMillis()
        var last = ""
        shown.forEach {
            val heading = ReminderTabKit.heading(it.saved, now, false)
            if (heading.isNotEmpty() && heading != last) item(key = "on $heading ${it.id}", span = { GridItemSpan(maxLineSpan) }) { DateHeading(heading) }
            last = heading
            item(key = it.id) { NoteCard(it, card, pens) { open(it) } }
        }
    }
}

@Composable
private fun NoteCard(item: Item, card: Card, pens: List<Color>, open: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val words = remember(item.peek, pens) { item.peek?.let { styled(it, pens) } ?: AnnotatedString("") }
    // One to a row, a card is as tall as its words, within bounds; otherwise its shape follows its width.
    val shape = if (card.ratio == 0f) Modifier.heightIn(min = 118.dp, max = 150.dp) else Modifier.aspectRatio(card.ratio)
    val selection = LocalSelection.current
    val picked = selection != null && item.key in selection.keys
    val round = RoundedCornerShape(card.corner.dp)
    Surface(shape.fillMaxWidth().clip(round).pickable(selection, item.key, open), shape = round, color = if (picked) colors.secondaryContainer else colors.surfaceVariant,
        contentColor = colors.onSurface, border = BorderStroke(if (picked) 3.dp else 1.dp, if (picked) colors.primary else colors.outlineVariant)) {
        Column {
            Box(Modifier.fillMaxWidth().height(3.dp).background(colors.primary))
            Column(Modifier.padding(card.pad.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(item.label.ifBlank { "Untitled" }, Modifier.fillMaxWidth(), textAlign = TextAlign.Center, fontWeight = FontWeight.Bold,
                    fontSize = card.name.sp, lineHeight = (card.name * 1.25f).sp, maxLines = card.names, overflow = TextOverflow.Ellipsis)
                Text(words, Modifier.fillMaxWidth().weight(1f, fill = false).clipToBounds(), color = colors.onSurfaceVariant,
                    fontSize = card.words.sp, lineHeight = (card.words * 1.4f).sp, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

private fun styled(note: NoteStyleKit.Note, pens: List<Color>): AnnotatedString {
    val out = AnnotatedString.Builder(note.text)
    var from = 0
    for (i in 1..note.text.length) if (i == note.text.length || note.marks[i] != note.marks[from]) {
        val m = note.marks[from]
        if (m != 0) out.addStyle(
            SpanStyle(
                color = if (NoteStyleKit.colour(m) > 0) pens[NoteStyleKit.colour(m) - 1] else Color.Unspecified,
                fontWeight = if (m and NoteStyleKit.BOLD != 0) FontWeight.Bold else null,
                fontStyle = if (m and NoteStyleKit.ITALIC != 0) FontStyle.Italic else null,
                textDecoration = if (m and NoteStyleKit.UNDERLINE != 0) TextDecoration.Underline else null,
            ), from, i,
        )
        from = i
    }
    return out.toAnnotatedString()
}
