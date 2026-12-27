package com.arkly.next

import android.app.KeyguardManager
import android.app.Notification
import android.provider.Settings
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import android.app.Service
import android.content.BroadcastReceiver
import android.content.IntentFilter
import android.media.VolumeProvider
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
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
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import org.json.JSONObject

/** What a ringing reminder does (Decisions 837, 904), as the current app's setting: sound, vibration, rise. */
enum class SoundMode(val text: String) { Alarm("Alarm tone"), Notification("Notification sound"), Audio("My audio file"), None("No sound") }

/** [uri] is a sound chosen from the phone's list, "" for its default; [title] its name. */
class SoundSetting(val mode: SoundMode, val vibrate: Boolean, val rise: Boolean, val uri: String = "", val title: String = "")

// Alarm tone: the phone's alarm sound, on the alarm volume, looping for at most a minute, optionally rising from silence.
// The settings live in app-private preferences, so a reminder that rings with the app closed can read them.
/** A reminder that rang and is not answered yet; [plays] when it has an alarm sound of its own. */
class Ring(val id: String, val title: String, val plays: Boolean, val at: Long)

object ReminderSound {
    // Reminders that rang together or within a minute of each other wait here for their answer (Decision 908).
    private val ringing = LinkedHashMap<String, Ring>()
    /** Rise with every ring, and with every ring or answer, so the alarm screen follows. */
    var rings by mutableIntStateOf(0)
        private set
    var changes by mutableIntStateOf(0)
        private set

    /** Oldest first. One unanswered for longer than the sound plays is left to its notification. */
    @Synchronized fun ringing(): List<Ring> {
        val old = System.currentTimeMillis() - CAP_MS
        ringing.values.removeAll { it.at < old }
        return ringing.values.toList()
    }

    @Synchronized private fun add(ring: Ring) {
        ringing()
        ringing.remove(ring.id)
        ringing[ring.id] = ring
        rings++; changes++
    }

    /** One reminder was snoozed or done: its card goes, and the sound goes on while another with a sound is waiting. */
    fun answered(context: Context, id: String) {
        val silent = synchronized(this) { ringing.remove(id); changes++; ringing().none { it.plays } }
        Handler(Looper.getMainLooper()).post {
            ReminderCard.remove(id)
            val service = ReminderSoundService.running()
            // Its notification is let go first, so silencing does not leave it behind.
            service?.drop(id.hashCode())
            if (silent) { if (service != null) service.hush() else stop(context) }
        }
    }


    const val CAP_MS = 60_000L
    const val RISE_MS = 20_000L
    private val waiting = ConcurrentHashMap<Int, Notification>() // the reminder's own notification, handed to the service
    private var vibrator: Vibrator? = null

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences("sound", Context.MODE_PRIVATE)

    private fun mode(name: String?) = SoundMode.entries.firstOrNull { it.name == name } ?: SoundMode.Alarm

    /** The setting of reminder [id]: its own where it has one, else that of all reminders. */
    fun setting(context: Context, id: String? = null): SoundSetting {
        if (id != null) own(context, id)?.let { return it }
        val p = prefs(context)
        return SoundSetting(mode(p.getString("mode", null)), p.getBoolean("vibrate", true), p.getBoolean("rise", false),
            p.getString("uri", "").orEmpty(), p.getString("title", "").orEmpty())
    }

    fun save(context: Context, s: SoundSetting) {
        prefs(context).edit().putString("mode", s.mode.name).putBoolean("vibrate", s.vibrate).putBoolean("rise", s.rise)
            .putString("uri", s.uri).putString("title", s.title).apply()
    }

    fun own(context: Context, id: String): SoundSetting? = prefs(context).getString("r_$id", null)?.let {
        runCatching { JSONObject(it) }.getOrNull()?.let { j ->
            SoundSetting(mode(j.optString("mode")), j.optBoolean("vibrate"), j.optBoolean("rise"), j.optString("uri"), j.optString("title"))
        }
    }

    /** Null makes the reminder follow the setting of all reminders again. */
    fun saveOwn(context: Context, id: String, s: SoundSetting?) {
        val edit = prefs(context).edit()
        if (s == null) edit.remove("r_$id")
        else edit.putString("r_$id", JSONObject().put("mode", s.mode.name).put("vibrate", s.vibrate).put("rise", s.rise).put("uri", s.uri).put("title", s.title).toString())
        edit.apply()
    }

    /** Volume 0..1 this long after the start, rising gently (as the current app's ramp). */
    fun volumeAt(elapsedMs: Long, rise: Boolean): Float {
        if (!rise) return 1f
        val v = (elapsedMs / RISE_MS.toFloat()).coerceIn(0f, 1f)
        return v * v
    }

    /** The screen is off or locked. */
    fun away(context: Context) = !(context.getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive ||
        (context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked

    /** Posts the reminder's notification and starts what the setting says. The notification is the service's own when the alarm plays, so there is one. */
    fun fire(context: Context, s: SoundSetting, id: String, title: String, notification: Notification, audio: () -> File?, screen: Intent, post: () -> Unit) {
        val nid = id.hashCode()
        val plays = s.mode == SoundMode.Alarm || s.mode == SoundMode.Audio
        add(Ring(id, title, plays, System.currentTimeMillis()))
        // A quiet one must not cut short the vibration of an alarm already ringing.
        if (s.vibrate && (plays || !ReminderSoundService.sounding())) vibrate(context, repeat = plays)
        // Read before anything wakes the phone.
        val away = away(context)
        // Posted before the screen is woken: a phone that is already lit shows no full-screen notification.
        post()
        if (away) {
            // Allowed over other apps, the alarm screen is opened here too, for phones that ignore the notification's request.
            if (Settings.canDrawOverlays(context)) runCatching { context.startActivity(screen) }
            wakeScreen(context)
        }
        // The card over other apps, on a locked phone too, where it waits underneath (as Decisions 373, 374).
        val card = Settings.canDrawOverlays(context)
        if (card) Handler(Looper.getMainLooper()).post { ReminderCard.show(context, id, title) }
        // The service also keeps the app running while a quiet reminder's card is up (as Decision 375).
        if (!plays && !card) return
        waiting[nid] = notification
        try {
            // Without the file the phone's alarm tone rings instead.
            val path = if (s.mode == SoundMode.Audio) runCatching { audio()?.path }.getOrNull() else null
            ContextCompat.startForegroundService(context, Intent(context, ReminderSoundService::class.java).putExtra("nid", nid).putExtra("rise", s.rise)
                .putExtra("plays", plays).putExtra("path", path).putExtra("uri", if (s.mode == SoundMode.Alarm) s.uri else ""))
        } catch (e: Exception) { // the phone refused a service from the background: the notification still shows
            waiting.remove(nid)
            cancelVibration(context)
            if (s.vibrate) vibrate(context, repeat = false)
        }
    }

    // Turns the screen on even where the phone does not allow the alarm screen (as Decision 370).
    @Suppress("DEPRECATION")
    private fun wakeScreen(context: Context) {
        runCatching {
            (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
                .newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP or PowerManager.ON_AFTER_RELEASE, "arkly:reminder-screen").acquire(10_000L)
        }
    }

    internal fun take(nid: Int): Notification? = waiting.remove(nid)

    /** Ends the sound and the vibration of a ring that is playing. The notification stays. */
    fun stop(context: Context) {
        cancelVibration(context)
        val service = ReminderSoundService.running()
        if (service != null) Handler(Looper.getMainLooper()).post { service.hush() }
        else context.stopService(Intent(context, ReminderSoundService::class.java))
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
    private var plain: File? = null
    private var session: MediaSession? = null
    // A volume key silences the ring (as Decision 434): the session receives the keys, also with the screen off.
    private val keys = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = hush()
    }
    private var listening = false
    private val stopper = Runnable { hush() }
    private val ramp = object : Runnable {
        override fun run() {
            val p = player ?: return
            val v = ReminderSound.volumeAt(System.currentTimeMillis() - startedAt, rise)
            try { p.setVolume(v, v) } catch (e: Exception) { return }
            if (v < 1f) handler.postDelayed(this, 400)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private var front = 0 // the notification the service stands on
    private val notes = LinkedHashMap<Int, Notification>() // of every reminder sharing this sound

    private fun stand(nid: Int, note: Notification) {
        if (Build.VERSION.SDK_INT >= 29) startForeground(nid, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) else startForeground(nid, note)
        front = nid
    }

    // An answered one is let go; if the service stood on it, it moves to another, or ends.
    fun drop(nid: Int) {
        notes.remove(nid) ?: return
        if (nid != front) return
        stopForeground(STOP_FOREGROUND_REMOVE)
        front = 0
        val next = notes.entries.firstOrNull()
        if (next == null) stopSelf() else runCatching { stand(next.key, next.value) }
    }

    /** Silences sound and vibration. The service stays only while a card needs the app running. */
    fun hush() {
        quiet()
        ReminderSound.cancelVibration(this)
        if (!ReminderCard.any()) stopSelf()
    }

    private fun quiet() {
        handler.removeCallbacks(stopper)
        handler.removeCallbacks(ramp)
        runCatching { wake?.takeIf { it.isHeld }?.release() }
        player?.let { runCatching { it.stop() }; runCatching { it.release() } }
        player = null
        plain?.delete()
        runCatching { session?.release() }
        session = null
        if (listening) runCatching { unregisterReceiver(keys) }
        listening = false
    }

    companion object {
        @Volatile private var live: ReminderSoundService? = null
        fun running() = live
        fun sounding() = live?.player != null
    }

    override fun onCreate() { super.onCreate(); live = this }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val nid = intent?.getIntExtra("nid", 0) ?: 0
        val own = ReminderSound.take(nid)
        if (own == null) { if (notes.isEmpty()) stopSelf(); return START_NOT_STICKY }
        val path = intent?.getStringExtra("path")
        val under = if (front != 0 && front != nid) notes[front] else null
        notes[nid] = own
        try {
            if (under != null) stand(front, under) else stand(nid, own)
        } catch (e: Exception) { // not allowed to run in the foreground: the notification is posted already
            notes.remove(nid)
            if (notes.isEmpty()) stopSelf()
            return START_NOT_STICKY
        }
        // A quiet one only keeps the app running for its card.
        if (intent?.getBooleanExtra("plays", false) != true) return START_NOT_STICKY
        if (player != null) {
            // Another one is ringing already: its sound goes on for both, for a full minute from now.
            path?.let { File(it).delete() }
            handler.removeCallbacks(stopper)
            handler.postDelayed(stopper, ReminderSound.CAP_MS)
            runCatching { wake?.acquire(ReminderSound.CAP_MS + 5000) }
            return START_NOT_STICKY
        }
        rise = intent?.getBooleanExtra("rise", false) == true
        try {
            wake = (getSystemService(POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "arkly:reminder-sound").apply { acquire(ReminderSound.CAP_MS + 5000) }
        } catch (e: Exception) { /* no wake lock: the sound may wait for the screen */ }
        plain?.delete()
        plain = path?.let { File(it) }
        val chosen = intent?.getStringExtra("uri").orEmpty()
        armKeys()
        play(plain, if (chosen.isEmpty()) null else Uri.parse(chosen), fallback = plain != null || chosen.isNotEmpty())
        handler.postDelayed(stopper, ReminderSound.CAP_MS)
        return START_NOT_STICKY
    }

    // A chosen sound or file that cannot be played gives way to the phone's alarm tone.
    private fun play(file: File?, chosen: Uri?, fallback: Boolean) {
        fun usual() { if (fallback) play(null, null, false) else hush() }
        player?.let { runCatching { it.release() } }
        val p = MediaPlayer()
        player = p
        try {
            p.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            if (file != null) file.inputStream().use { p.setDataSource(it.fd) }
            else p.setDataSource(this, chosen ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))
            p.isLooping = true
            p.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK)
            val first = ReminderSound.volumeAt(0, rise)
            p.setVolume(first, first)
            p.setOnPreparedListener { it.start(); startedAt = System.currentTimeMillis(); if (rise) handler.post(ramp) }
            p.setOnErrorListener { _, _, _ -> usual(); true }
            p.prepareAsync()
        } catch (e: Exception) { usual() }
    }

    private fun armKeys() {
        runCatching {
            session?.release()
            session = MediaSession(this, "arkly-reminder-keys").apply {
                setPlaybackState(PlaybackState.Builder().setState(PlaybackState.STATE_PLAYING, 0L, 1f).build())
                setPlaybackToRemote(object : VolumeProvider(VolumeProvider.VOLUME_CONTROL_RELATIVE, 100, 50) {
                    override fun onAdjustVolume(direction: Int) { if (direction != 0) handler.post { hush() } }
                })
                isActive = true
            }
        }
        if (!listening) listening = runCatching {
            ContextCompat.registerReceiver(this, keys, IntentFilter("android.media.VOLUME_CHANGED_ACTION"), ContextCompat.RECEIVER_EXPORTED)
        }.isSuccess
    }

    override fun onDestroy() {
        if (live === this) live = null
        quiet()
        ReminderSound.cancelVibration(this)
        runCatching { stopForeground(STOP_FOREGROUND_DETACH) } // the reminder's notification stays
        super.onDestroy()
    }
}
