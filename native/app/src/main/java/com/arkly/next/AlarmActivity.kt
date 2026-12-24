package com.arkly.next

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import java.lang.ref.WeakReference
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * The screen a ringing reminder opens over the lock screen, turning the screen on (Decision 905, as Decisions 368 to 376 and 441).
 * It shows the title the notification shows and reads nothing else. A volume key silences the ring; the screen and the swipe stay.
 */
class AlarmActivity : ComponentActivity() {
    private val handler = Handler(Looper.getMainLooper())
    private val close = Runnable { finish() }
    // The screen is held on here, so it goes off only by the power button, which silences too.
    private val off = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = ReminderSound.stop(context)
    }
    private var title by mutableStateOf("")
    private var reminder = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        open = WeakReference(this)
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
        @Suppress("DEPRECATION")
        window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        ContextCompat.registerReceiver(this, off, IntentFilter(Intent.ACTION_SCREEN_OFF), ContextCompat.RECEIVER_EXPORTED)
        show(intent)
        setContent {
            ArklyTheme {
                Surface(Modifier.fillMaxSize()) {
                    Column(Modifier.safeDrawingPadding().padding(24.dp), Arrangement.Center, Alignment.CenterHorizontally) {
                        Text("Reminder", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(title, Modifier.padding(top = 16.dp, bottom = 48.dp), style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center)
                        SwipeTrack({ answer(true) }, { answer(false) })
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); show(intent) }

    private fun show(intent: Intent) {
        reminder = intent.data?.schemeSpecificPart.orEmpty()
        title = intent.getStringExtra(TITLE).orEmpty()
        handler.removeCallbacks(close)
        handler.postDelayed(close, ReminderSound.CAP_MS) // a minute, like the sound; the notification stays
    }

    private fun answer(snooze: Boolean) {
        ReminderSound.stop(this)
        Reminders.answer(this, reminder, snooze)
        finish()
    }

    // Press and release are both taken, so the phone neither changes the volume nor shows its panel.
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val key = event.keyCode
        if (key != KeyEvent.KEYCODE_VOLUME_UP && key != KeyEvent.KEYCODE_VOLUME_DOWN && key != KeyEvent.KEYCODE_VOLUME_MUTE) return super.dispatchKeyEvent(event)
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) ReminderSound.stop(this)
        return true
    }

    override fun onDestroy() {
        handler.removeCallbacks(close)
        runCatching { unregisterReceiver(off) }
        if (open?.get() === this) open = null
        super.onDestroy()
    }

    companion object {
        private const val TITLE = "title"
        private var open: WeakReference<AlarmActivity>? = null

        fun intent(context: Context, id: String, title: String): Intent = Intent(context, AlarmActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP).setData(Uri.parse("arkly:$id")).putExtra(TITLE, title)

        /** Closes the screen when the reminder was answered elsewhere. */
        fun closeFor(id: String) {
            val a = open?.get() ?: return
            a.runOnUiThread { if (a.reminder == id) a.finish() }
        }
    }
}

// Swipe the handle left to snooze, right to stop; released short of an end it returns, so a touch does nothing.
@Composable
private fun SwipeTrack(snooze: () -> Unit, stop: () -> Unit) {
    val scope = rememberCoroutineScope()
    val x = remember { Animatable(0f) }
    var width by remember { mutableIntStateOf(0) }
    val knob = with(LocalDensity.current) { 72.dp.toPx() }
    val reach = ((width - knob) / 2f).coerceAtLeast(1f)
    Surface(Modifier.fillMaxWidth().height(84.dp).onSizeChanged { width = it.width }, shape = CircleShape, color = MaterialTheme.colorScheme.surfaceVariant) {
        Box(contentAlignment = Alignment.Center) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 24.dp), Arrangement.SpaceBetween) {
                Text("Snooze")
                Text("Stop")
            }
            Surface(Modifier.offset { IntOffset(x.value.roundToInt(), 0) }.size(72.dp).draggable(
                rememberDraggableState { d -> scope.launch { x.snapTo((x.value + d).coerceIn(-reach, reach)) } },
                Orientation.Horizontal,
                onDragStopped = {
                    if (x.value <= -reach * 0.8f) snooze() else if (x.value >= reach * 0.8f) stop() else x.animateTo(0f)
                },
            ), shape = CircleShape, color = MaterialTheme.colorScheme.primary) {}
        }
    }
}
