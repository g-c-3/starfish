@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import com.arkly.next.store.ReminderTabKit
import java.text.DateFormat
import java.util.Date

/** All, Upcoming and Completed, by a tap or a sideways swipe (current app, Decisions 357, 358 and 366). [found] is the search's result. */
@Composable
fun ReminderTabs(found: List<Item>, tab: String, pick: (String) -> Unit, open: (Item) -> Unit) {
    val tabs = ReminderTabKit.TABS
    val density = LocalDensity.current
    val current by rememberUpdatedState(tab)
    FlowRow(Modifier.padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        tabs.forEach { FilterChip(it == tab, { pick(it) }, { Text(it) }) }
    }
    val swipe = Modifier.pointerInput(Unit) {
        var moved = 0f
        detectHorizontalDragGestures(onDragStart = { moved = 0f }, onDragEnd = {
            val step = if (moved <= -70.dp.toPx()) 1 else if (moved >= 70.dp.toPx()) -1 else 0
            tabs.getOrNull(tabs.indexOf(current) + step)?.let(pick)
        }) { change, dx -> change.consume(); moved += dx }
    }
    Box(Modifier.fillMaxSize().then(swipe)) {
        AnimatedContent(tab, transitionSpec = { pageMotion(tabs.indexOf(targetState) > tabs.indexOf(initialState), density) }, label = "tab") { shownTab ->
            val now = System.currentTimeMillis()
            val date = { t: Long -> DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(t)) }
            val kept = found.filter { it.rem != null }
            val rems = kept.map { it.rem!! }
            val rows = ReminderTabKit.rows(rems, shownTab, now)
            // Select all and the actions reach only what this tab shows.
            val selection = LocalSelection.current
            if (shownTab == tab && selection != null) SideEffect {
                val here = rows.mapTo(LinkedHashSet()) { kept[it.index].key } // the tab's order, which numbering follows
                if (shownTab != "Completed") found.filter { it.rem == null }.forEach { here.add(it.key) }
                here.remove("")
                selection.visible = here.toList()
            }
            LazyColumn(Modifier.fillMaxSize()) {
                // One that could not be saved has no time yet; its text must stay in sight.
                if (shownTab != "Completed") found.filter { it.rem == null }.forEach { item { Entry(it) { open(it) } } }
                if (rows.isEmpty() && found.size == kept.size) item { Text("Nothing here yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                var last = ""
                rows.forEach { row ->
                    val rem = rems[row.index]
                    val heading = ReminderTabKit.heading(row.at, now, shownTab == "Upcoming")
                    if (heading.isNotEmpty() && heading != last) item { DateHeading(heading) }
                    last = heading
                    val source = kept[row.index]
                    item(key = "${source.id}-${row.due ?: ""}") { Entry(source.copy(detail = ReminderTabKit.line(rem, row, now, date)), faded = ReminderTabKit.done(rem, row, now)) { open(source) } }
                }
            }
        }
    }
}
