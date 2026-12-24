package com.arkly.next

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.dp

/** What leaving the page would lose, and what to do with it when the person says so (Decision 901). */
class Unsaved(val dirty: Boolean, val title: String, val text: String, val yes: String, val discard: () -> Unit)

val LocalLeave = compositionLocalOf<MutableList<() -> Unsaved>?> { null }

@Composable
fun LeaveGuard(dirty: Boolean, title: String, text: String, yes: String = "Discard", discard: () -> Unit = {}) {
    val guards = LocalLeave.current
    val now by rememberUpdatedState(Unsaved(dirty, title, text, yes, discard))
    DisposableEffect(guards) {
        val guard = { now }
        guards?.add(guard)
        onDispose { guards?.remove(guard) }
    }
}

/** A form guards what was typed: [fields] as they are once [ready] is the unchanged state. */
@Composable
fun FormGuard(vararg fields: Any?, ready: Boolean = true) {
    val value = fields.joinToString("\u0001") { it.toString() }
    var first by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
    if (ready && first == null) first = value
    LeaveGuard(first != null && value != first, "Leave without saving?", "What you changed here will be lost.")
}

/**
 * The question as a step inside the page: the page leaves and the question arrives as pages do, but the page stays composed
 * underneath, so Keep returns to it as it was.
 */
@Composable
fun LeaveStep(asking: Unsaved?, keep: () -> Unit, discard: () -> Unit, page: @Composable () -> Unit) {
    val density = LocalDensity.current
    val focus = LocalFocusManager.current
    var last by remember { mutableStateOf<Unsaved?>(null) } // the words stay while the question leaves
    if (asking != null) last = asking
    LaunchedEffect(asking != null) { if (asking != null) focus.clearFocus() }
    val away = asking != null
    val alpha by animateFloatAsState(if (away) 0f else 1f, tween(if (away) 130 else 300, if (away) 0 else 110), label = "leave")
    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize().graphicsLayer { this.alpha = alpha }) { page() }
        val motion = pageMotion(true, density)
        val back = pageMotion(false, density)
        AnimatedVisibility(away, enter = motion.targetContentEnter, exit = back.initialContentExit) {
            Surface(Modifier.fillMaxSize()) {
                val q = last
                if (q != null) Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(q.title, style = MaterialTheme.typography.titleLarge)
                    Text(q.text)
                    Button(keep, Modifier.fillMaxWidth().heightIn(min = 52.dp)) { Text("Keep") }
                    OutlinedButton(discard, Modifier.fillMaxWidth().heightIn(min = 52.dp)) { Text(q.yes) }
                }
            }
        }
    }
}
