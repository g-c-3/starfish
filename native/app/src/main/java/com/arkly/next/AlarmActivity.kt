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
import androidx.compose.runtime.*
import androidx.core.content.ContextCompat
import java.lang.ref.WeakReference

/**
 * The screen a ringing reminder opens over the lock screen, turning the screen on (Decision 905, as Decisions 368 to 376 and 441).
 * It shows the title the notification shows and reads nothing else. A volume key silences the ring; the screen and the swipe stay.
 */
class AlarmActivity : ComponentActivity() {
    private val handler = Handler(Looper.getMainLooper())
    private val close = Runnable { finish() }
    // The screen is held on here, so it goes off only by the power button, which silences too.
    private val off = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = silence()
    }
    private var title by mutableStateOf("")
    private var reminder by mutableStateOf("")
    private var ringing by mutableStateOf(true)
    private var answered = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        open = WeakReference(this)
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
        @Suppress("DEPRECATION")
        window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        ContextCompat.registerReceiver(this, off, IntentFilter(Intent.ACTION_SCREEN_OFF), ContextCompat.RECEIVER_EXPORTED)
        show(intent)
        setContent {
            // The screen is dark whatever the phone's theme: it opens at night as often as by day.
            ArklyTheme(dark = true) { key(reminder) { AlarmFace(title, ringing, { answer(it) }, { finish() }) } }
        }
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); show(intent) }

    private fun show(intent: Intent) {
        reminder = intent.data?.schemeSpecificPart.orEmpty()
        title = intent.getStringExtra(TITLE).orEmpty()
        ringing = true
        answered = false
        handler.removeCallbacks(close)
        handler.postDelayed(close, ReminderSound.CAP_MS) // a minute, like the sound; the notification stays
    }

    private fun silence() {
        ReminderSound.stop(this)
        ringing = false
    }

    private fun answer(snooze: Boolean) {
        ReminderSound.stop(this)
        answered = true // so the answer coming back does not close the screen before it has left
        Reminders.answer(this, reminder, snooze)
    }

    // Press and release are both taken, so the phone neither changes the volume nor shows its panel.
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val key = event.keyCode
        if (key != KeyEvent.KEYCODE_VOLUME_UP && key != KeyEvent.KEYCODE_VOLUME_DOWN && key != KeyEvent.KEYCODE_VOLUME_MUTE) return super.dispatchKeyEvent(event)
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) silence()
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
            a.runOnUiThread { if (a.reminder == id && !a.answered) a.finish() }
        }
    }
}
