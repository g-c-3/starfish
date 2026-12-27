package com.arkly.next

import android.app.NotificationManager
import android.content.Context
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.WindowManager
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.savedstate.SavedStateRegistry
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * The card over whatever app is open (Decisions 909, 910, as 373 to 375): one window, one card at a time, oldest first, with the
 * title the notification shows and the swipe track. A card stays until its reminder is answered or its notification goes. Added on a
 * locked phone too: it waits under the lock screen. Needs "Show over other apps". Everything here runs on the main thread.
 */
object ReminderCard {
    private class Card(val id: String, val title: String) { var leaving = false }

    private const val CHECK_MS = 2000L
    private val handler = Handler(Looper.getMainLooper())
    private val cards = mutableStateListOf<Card>()
    private var view: ComposeView? = null
    private var checking = false

    fun any() = cards.any { !it.leaving }

    fun show(context: Context, id: String, title: String) {
        val app = context.applicationContext
        if (!Settings.canDrawOverlays(app)) return
        if (cards.none { it.id == id && !it.leaving }) cards.add(Card(id, title)) // ringing again keeps its place
        if (view == null) runCatching { open(app) }.onFailure { cards.clear(); view = null }
        if (!checking && view != null) { checking = true; handler.postDelayed({ check(app) }, CHECK_MS) }
    }

    /** Answered somewhere else; one being swiped finishes leaving by itself. */
    fun remove(id: String) {
        cards.removeAll { it.id == id && !it.leaving }
        closeIfEmpty()
    }

    private fun drop(card: Card) {
        cards.remove(card)
        closeIfEmpty()
    }

    private fun closeIfEmpty() {
        val shown = view ?: return
        if (cards.isNotEmpty()) return
        view = null
        runCatching { (shown.context.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(shown) }
        shown.disposeComposition()
    }

    // A notification swiped away or answered from the shade takes its card with it.
    private fun check(context: Context) {
        val showing = runCatching { context.getSystemService(NotificationManager::class.java).activeNotifications.map { it.id }.toSet() }.getOrNull()
        if (showing != null) cards.filter { !it.leaving && it.id.hashCode() !in showing }.forEach { ReminderSound.answered(context, it.id) }
        if (cards.isEmpty()) checking = false else handler.postDelayed({ check(context) }, CHECK_MS)
    }

    // A window of its own has no activity around it; Compose needs these two from whoever holds the view.
    private class Owner : SavedStateRegistryOwner {
        private val registry = LifecycleRegistry(this)
        private val saved = SavedStateRegistryController.create(this)
        override val lifecycle: Lifecycle get() = registry
        override val savedStateRegistry: SavedStateRegistry get() = saved.savedStateRegistry

        init {
            saved.performRestore(null)
            registry.currentState = Lifecycle.State.RESUMED
        }
    }

    private fun open(context: Context) {
        val made = ComposeView(context)
        val owner = Owner()
        made.setViewTreeLifecycleOwner(owner)
        made.setViewTreeSavedStateRegistryOwner(owner)
        made.setContent {
            ArklyTheme(dark = true) {
                Box(Modifier.fillMaxWidth().padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                    Box(Modifier.widthIn(max = 600.dp)) {
                        cards.firstOrNull()?.let { card -> key(card) { FixedText { CardView(context, card, cards.count { it !== card && !it.leaving }) } } }
                    }
                }
            }
        }
        @Suppress("DEPRECATION")
        val type = if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY else WindowManager.LayoutParams.TYPE_PHONE
        val place = WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT, type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL, PixelFormat.TRANSLUCENT)
        place.gravity = Gravity.CENTER
        (context.getSystemService(Context.WINDOW_SERVICE) as WindowManager).addView(made, place)
        view = made
    }

    @Composable
    private fun CardView(context: Context, card: Card, waiting: Int) {
        val still = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
        val enter = remember { Animatable(if (still) 1f else 0f) }
        val dust = rememberDust()
        var toward by remember { mutableIntStateOf(0) }
        val scope = rememberCoroutineScope()
        LaunchedEffect(Unit) { enter.animateTo(1f, tween(300, 0, CubicBezierEasing(0.16f, 1f, 0.3f, 1f))) }
        Box(contentAlignment = Alignment.Center) {
        Surface(
            Modifier.fillMaxWidth().graphicsLayer {
                alpha = enter.value
                translationY = (1f - enter.value) * 44.dp.toPx()
            }.dust(dust),
            shape = RoundedCornerShape(28.dp), color = Color(0xF70F2019), contentColor = MaterialTheme.colorScheme.onSurface,
        ) {
            Column(Modifier.padding(18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("REMINDER", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelMedium, letterSpacing = 4.sp)
                Text(card.title, Modifier.padding(top = 8.dp, bottom = 18.dp), style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, maxLines = 4)
                if (waiting > 0) Text("$waiting more after this", Modifier.padding(bottom = 12.dp), color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodyMedium)
                SwipeTrack(!still && toward == 0) { snooze ->
                    if (card.leaving) return@SwipeTrack
                    card.leaving = true
                    toward = if (snooze) -1 else 1
                    ReminderSound.answered(context, card.id)
                    Reminders.answer(context, card.id, snooze)
                    scope.launch {
                        if (still) delay(STILL_MS) else {
                            delay(SETTLE_MS)
                            // Little rise: the card's window is only as tall as the card.
                            dust.blow(if (snooze) -1 else 1, 0.75f, 0.25f, if (snooze) Color(0xFF4CC794) else Color(0xFFE24848))
                            delay(150)
                        }
                        drop(card)
                    }
                }
            }
        }
        if (toward != 0) Surface(shape = RoundedCornerShape(50), color = Color(0xF70F2019), modifier = Modifier.graphicsLayer { alpha = dust.word(still) }) {
            Text(if (toward < 0) "Snoozed" else "Stopped", Modifier.padding(horizontal = 28.dp, vertical = 12.dp), color = if (toward < 0) Color(0xFF9FE0C2) else Color(0xFFFF7A7A),
                style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        }
        }
    }
}
