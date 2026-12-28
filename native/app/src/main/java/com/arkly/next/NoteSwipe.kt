package com.arkly.next

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.arkly.next.store.Store

/**
 * A note opened from the Notes list: a swipe moves through [order], the list as it was shown (current app, Decision 419; native, 959).
 * No swipe while the keyboard, dictation, the List choice or a selection is up.
 */
@Composable
fun NoteSwipe(store: Store, order: List<String>, start: String, back: () -> Unit, changed: () -> Unit, deleted: () -> Unit) {
    val pager = rememberPagerState(initialPage = order.indexOf(start).coerceAtLeast(0)) { order.size }
    var free by remember { mutableStateOf(true) }
    HorizontalPager(pager, Modifier.fillMaxSize(), userScrollEnabled = free, key = { order[it] }) { i ->
        Box(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
            val shown = pager.settledPage == i
            NotePage(store, order[i], back, changed, shown, { if (shown) free = it }, deleted)
        }
    }
}
