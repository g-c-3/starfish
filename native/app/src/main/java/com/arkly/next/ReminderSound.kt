package com.arkly.next

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.content.ContextCompat
import java.util.concurrent.ConcurrentHashMap

/** What a ringing reminder does (Decision 837), as the current app's global setting: sound, vibration, rise. */
enum class SoundMode(val text: String) { Alarm("Alarm tone"), Notification("Notification sound"), None("No sound") }

class SoundSetting(val mode: SoundMode, val vibrate: Boolean, val rise: Boolean)

// Alarm tone: the phone's alarm sound, on the alarm volume, looping for at most a minute, optionally rising from silence.
// The settings live in app-private preferences, so a reminder that rings with the app closed can read them.
object ReminderSound {
    const val CAP_MS = 60_000L
    const val RISE_MS = 20_000L
    private val waiting = ConcurrentHashMap<Int, Notification>() // the reminder's own notification, handed to the service
    private var vibrator: Vibrator? = null

    fun setting(context: Context): SoundSetting {
        val p = context.applicationContext.getSharedPreferences("sound", Context.MODE_PRIVATE)
        val mode = SoundMode.entries.firstOrNull { it.name == p.getString("mode", null) } ?: SoundMode.Alarm
        return SoundSetting(mode, p.getBoolean("vibrate", true), p.getBoolean("rise", false))
    }

    fun save(context: Context, s: SoundSetting) {
        context.applicationContext.getSharedPreferences("sound", Context.MODE_PRIVATE).edit()
            .putString("mode", s.mode.name).putBoolean("vibrate", s.vibrate).putBoolean("rise", s.rise).apply()
    }

    /** Volume 0..1 this long after the start, rising gently (as the current app's ramp). */
    fun volumeAt(elapsedMs: Long, rise: Boolean): Float {
        if (!rise) return 1f
        val v = (elapsedMs / RISE_MS.toFloat()).coerceIn(0f, 1f)
        return v * v
    }

    /** Posts the reminder's notification and starts what the setting says. The notification is the service's own when the alarm plays, so there is one. */
    fun fire(context: Context, id: String, nid: Int, notification: Notification, post: () -> Unit) {
        val s = setting(context)
        if (s.vibrate) vibrate(context, repeat = s.mode == SoundMode.Alarm)
        if (s.mode != SoundMode.Alarm) { post(); return }
        waiting[nid] = notification
        try {
            ContextCompat.startForegroundService(context, Intent(context, ReminderSoundService::class.java).putExtra("nid", nid).putExtra("rise", s.rise))
        } catch (e: Exception) { // the phone refused a service from the background: the notification still shows
            waiting.remove(nid)
            cancelVibration(context)
            if (s.vibrate) vibrate(context, repeat = false)
            post()
        }
    }

    internal fun take(nid: Int): Notification? = waiting.remove(nid)

    /** Ends the sound and the vibration of a ring that is playing. The notification stays. */
    fun stop(context: Context) {
        cancelVibration(context)
        context.stopService(Intent(context, ReminderSoundService::class.java))
    }

    // One Vibrator for the whole app: a cancel only reaches a vibration started through the same object (current app, Decision 441).
    @Synchronized private fun vibrator(context: Context): Vibrator? {
        vibrator?.let { return it }
        val v = systemVibrator(context.applicationContext)
        return v.takeIf { it.hasVibrator() }.also { vibrator = it }
    }

    @Suppress("DEPRECATION")
    private fun systemVibrator(app: Context): Vibrator =
        if (Build.VERSION.SDK_INT >= 31) (app.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        else app.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator

    // A 3 s wait, then three 0.6 s buzzes 0.7 s apart and a 3 s pause, over again; once only when no alarm plays (current app).
    @Suppress("DEPRECATION")
    private fun vibrate(context: Context, repeat: Boolean) {
        val v = vibrator(context) ?: return
        val pattern = longArrayOf(if (repeat) 3000 else 0, 600, 700, 600, 700, 600, 3000)
        val again = if (repeat) 1 else -1
        val alarm = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(pattern, again), alarm)
        else v.vibrate(pattern, again, alarm)
    }

    fun cancelVibration(context: Context) { vibrator(context)?.cancel() }
}

/** Plays the alarm tone. A foreground service of type mediaPlayback, so the phone lets it run with the app closed. */
class ReminderSoundService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var player: MediaPlayer? = null
    private var wake: PowerManager.WakeLock? = null
    private var startedAt = 0L
    private var rise = false
    private val stopper = Runnable { stopSelf() }
    private val ramp = object : Runnable {
        override fun run() {
            val p = player ?: return
            val v = ReminderSound.volumeAt(System.currentTimeMillis() - startedAt, rise)
            try { p.setVolume(v, v) } catch (e: Exception) { return }
            if (v < 1f) handler.postDelayed(this, 400)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val nid = intent?.getIntExtra("nid", 0) ?: 0
        val own = ReminderSound.take(nid)
        if (own == null) { stopSelf(); return START_NOT_STICKY }
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(nid, own, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) else startForeground(nid, own)
        } catch (e: Exception) { // not allowed to run in the foreground: show the notification as it is
            androidx.core.app.NotificationManagerCompat.from(this).notify(nid, own)
            stopSelf(); return START_NOT_STICKY
        }
        rise = intent?.getBooleanExtra("rise", false) == true
        try {
            wake = (getSystemService(POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "arkly:reminder-sound").apply { acquire(ReminderSound.CAP_MS + 5000) }
        } catch (e: Exception) { /* no wake lock: the sound may wait for the screen */ }
        try {
            val tone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            player = MediaPlayer().apply {
                setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                setDataSource(this@ReminderSoundService, tone)
                isLooping = true
                setWakeMode(this@ReminderSoundService, PowerManager.PARTIAL_WAKE_LOCK)
                val first = ReminderSound.volumeAt(0, rise)
                setVolume(first, first)
                setOnPreparedListener { it.start(); startedAt = System.currentTimeMillis(); if (rise) handler.post(ramp) }
                setOnErrorListener { _, _, _ -> stopSelf(); true }
                prepareAsync()
            }
            handler.postDelayed(stopper, ReminderSound.CAP_MS)
        } catch (e: Exception) { stopSelf() }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacks(stopper); handler.removeCallbacks(ramp)
        player?.let { runCatching { it.stop() }; runCatching { it.release() } }
        player = null
        ReminderSound.cancelVibration(this)
        runCatching { wake?.takeIf { it.isHeld }?.release() }
        runCatching { stopForeground(STOP_FOREGROUND_DETACH) } // the reminder's notification stays
        super.onDestroy()
    }
}
