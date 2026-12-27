package com.arkly.next

import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import com.arkly.next.store.Store

// Touches on a page's controls are not swipes between recordings.
private fun Modifier.noSwipe() = pointerInput(Unit) { detectHorizontalDragGestures { change, _ -> change.consume() } }

/** The page of a recording opened from the Voice list: a swipe moves through [order], the list as it was shown (current app, Decision 313). */
@Composable
fun VoiceSwipe(store: Store, play: Playback, all: List<Item>, order: List<String>, start: String, back: () -> Unit, moved: (Item) -> Unit, edit: (Item) -> Unit, deleted: () -> Unit) {
    val pager = rememberPagerState(initialPage = order.indexOf(start).coerceAtLeast(0)) { order.size }
    val now by rememberUpdatedState(moved)
    LaunchedEffect(pager) { snapshotFlow { pager.settledPage }.collect { i -> all.firstOrNull { it.key == order.getOrNull(i) }?.let(now) } }
    HorizontalPager(pager, Modifier.fillMaxSize(), key = { order[it] }) { i ->
        // A deleted recording's page keeps what it showed while it leaves.
        val last = remember { arrayOfNulls<Item>(1) }
        all.firstOrNull { it.key == order[i] }?.let { last[0] = it }
        val item = last[0] ?: return@HorizontalPager
        Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
            Title(item.title, back)
            Text("Voice recording" + if (order.size > 1) " · ${i + 1}/${order.size}" else "", Modifier.padding(bottom = 12.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Box(Modifier.noSwipe()) { EntryActions(store, item, { edit(item) }, deleted) }
            Box(Modifier.noSwipe()) { StoredVoice(play, item.key, shown = pager.settledPage == i) }
            Text(item.detail, Modifier.fillMaxWidth().weight(1f).verticalScroll(rememberScrollState()))
        }
    }
}
