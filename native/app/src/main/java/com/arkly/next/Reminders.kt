package com.arkly.next

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import android.provider.Settings
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.arkly.next.store.RepeatKit
import com.arkly.next.store.Store
import com.arkly.next.store.change
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

private const val SNOOZE_MS = 10L * 60 * 1000 // as the current app (src/js/app.js SNOOZE_MS)
private const val ACT_SNOOZE = "com.arkly.next.SNOOZE" // the notification's Snooze button
private const val ACT_DONE = "com.arkly.next.DONE" // the notification's Done button
private const val ACT_WAKE = "com.arkly.next.SNOOZE_DUE" // the snooze alarm
private const val ACT_AGAIN = "com.arkly.next.AGAIN" // the second and third ring of an unanswered one
private const val RINGS = 3 // in all, as the current app (Decision 372)
private const val AGAIN_MS = 10L * 60 * 1000

private fun JSONObject.time(key: String): Long = if (isNull(key)) 0L else optLong(key)
private fun JSONObject.rule(): String? = if (isNull("repeat_rule")) null else optString("repeat_rule").ifEmpty { null }

// Only reminders made here carry "trial_alarm": imported ones still ring in the current app (Decision 832).
// A repeating reminder keeps one alarm, for its next time; each ring sets the next (Decision 836).
object Reminders {
    fun save(context: Context, store: Store, text: String, at: Long, repeat: String? = null, sound: SoundSetting? = null): String {
        val id = UUID.randomUUID().toString()
        val now = System.currentTimeMillis()
        store.put(id, JSONObject().put("id", id).put("type", "reminder").put("_category", "reminders")
            .put("label", text.lineSequence().first().take(60)).put("body_text", text).put("fire_at", at)
            .put("repeat_rule", repeat ?: JSONObject.NULL)
            .put("is_private", 0).put("replied", 1).put("created_at", now).put("updated_at", now).put("trial_alarm", 1))
        ReminderSound.saveOwn(context, id, sound)
        arm(context, store, id)
        return id
    }

    private fun alarm(context: Context, id: String, action: String?, count: Int = 0) = PendingIntent.getBroadcast(context, 0,
        Intent(context, ReminderReceiver::class.java).setAction(action).setData(Uri.parse("arkly:$id")).putExtra("count", count), // the id only; no text leaves the store
        PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0))

    private fun schedule(context: Context, id: String, at: Long, action: String?, count: Int = 0) {
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        if (Build.VERSION.SDK_INT >= 23) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(context, id, action, count))
        else alarms.setExact(AlarmManager.RTC_WAKEUP, at, alarm(context, id, action, count))
    }

    /** Snooze or Done from the alarm screen: the notification's own actions. */
    fun answer(context: Context, id: String, snooze: Boolean) = alarm(context, id, if (snooze) ACT_SNOOZE else ACT_DONE).send()

    private fun cancelAlarms(context: Context, id: String) {
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarms.cancel(alarm(context, id, null))
        alarms.cancel(alarm(context, id, ACT_WAKE))
    }

    private fun cancelAgain(context: Context, id: String) =
        (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(alarm(context, id, ACT_AGAIN))

    // Answered, or swiped away, leaves no notification; then nothing rings again.
    private fun unanswered(context: Context, id: String) =
        context.getSystemService(NotificationManager::class.java).activeNotifications.any { it.id == id.hashCode() }

    private fun dismiss(context: Context, id: String) = NotificationManagerCompat.from(context).cancel(id.hashCode())

    /** Sets the alarms of one reminder from what is stored: its next ring and a pending snooze. Earlier alarms of it are dropped first. */
    fun arm(context: Context, store: Store, id: String) {
        cancelAlarms(context, id)
        val e = store.alone { store.get(id) } ?: return
        if (e.optInt("trial_alarm") != 1 || !e.isNull("deleted_at") || !e.isNull("completed_at")) return
        val now = System.currentTimeMillis()
        RepeatKit.nextRing(e.time("fire_at"), e.rule(), e.optInt("rang") == 1, now)?.let { schedule(context, id, it, null) }
        val snooze = e.time("snoozed_until")
        if (snooze > now) schedule(context, id, snooze, ACT_WAKE)
    }

    /** After a restart or update: alarms are set again, and what came due meanwhile rings now. */
    fun restore(context: Context, store: Store) {
        val open = mutableListOf<Triple<String, Boolean, Boolean>>() // id, a one-off missed, a snooze missed
        val now = System.currentTimeMillis()
        store.each { id, e ->
            if (e.optInt("trial_alarm") == 1 && e.isNull("deleted_at") && e.isNull("completed_at")) {
                val missed = e.rule() == null && e.optInt("rang") == 0 && e.time("fire_at") <= now
                val snoozed = e.time("snoozed_until")
                open.add(Triple(id, missed, snoozed in 1..now))
            }
        }
        open.forEach { (id, missed, woke) ->
            arm(context, store, id)
            if (woke) ring(context, store, id, snooze = true) else if (missed) ring(context, store, id)
        }
    }

    fun ring(context: Context, store: Store, id: String, snooze: Boolean = false, count: Int = 1) {
        val again = count > 1
        if (again && !unanswered(context, id)) return
        val found = store.alone { store.get(id) }?.takeIf { it.isNull("deleted_at") && it.isNull("completed_at") } ?: return
        val repeating = found.rule() != null
        if (snooze) store.change(id) { it.remove("snoozed_until") }
        if (repeating && !snooze && !again) arm(context, store, id) // the next time is set whatever happens below
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        val sound = ReminderSound.setting(context, id)
        val mode = sound.mode
        // A chosen notification sound needs its own channel, for the same reason.
        val own = if (mode == SoundMode.Notification && sound.uri.isNotEmpty()) Uri.parse(sound.uri) else null
        // A channel's sound is fixed once it is made, so the sound and the quiet kinds are two channels; the alarm and the vibration are played by code.
        val usual = if (own != null) "rem_n_${sound.uri.hashCode()}" else if (mode == SoundMode.Notification) "rem_sound" else "rem_quiet"
        // With the card about to show on a phone in use, the notification goes straight to the shade: no banner beside the card (Decision 942).
        val beside = Settings.canDrawOverlays(context) && !ReminderSound.away(context)
        val channel = if (beside) "${usual}_card" else usual
        if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager::class.java).apply {
            deleteNotificationChannel("reminders") // the first trial channel, whose sound the phone may have muted
            createNotificationChannel(NotificationChannel("rem_sound", "Reminders", NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(false) })
            createNotificationChannel(NotificationChannel("rem_quiet", "Reminders (alarm or silent)", NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null); enableVibration(false) })
            // Default importance keeps a notification sound and shows no banner; low is silent too.
            if (beside) createNotificationChannel(NotificationChannel(channel, if (own != null) "Reminders with the card: ${sound.title}" else if (mode == SoundMode.Notification) "Reminders with the card" else "Reminders with the card (alarm or silent)",
                if (mode == SoundMode.Notification) NotificationManager.IMPORTANCE_DEFAULT else NotificationManager.IMPORTANCE_LOW).apply {
                enableVibration(false)
                if (own != null) setSound(own, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build())
                else if (mode != SoundMode.Notification) setSound(null, null)
            })
            if (own != null) createNotificationChannel(NotificationChannel(usual, "Reminders: ${sound.title}", NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(own, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build()); enableVibration(false)
            })
        }
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java),
            if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0)
        // With the screen off or locked this opens the alarm screen; in use, the phone shows a banner instead.
        val screen = PendingIntent.getActivity(context, 0, AlarmActivity.intent(context, id, found.optString("label")),
            PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0))
        val note = NotificationCompat.Builder(context, channel)
            .setCategory(NotificationCompat.CATEGORY_ALARM).apply { if (!beside) setFullScreenIntent(screen, true) }
            .setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle(found.optString("label"))
            .setPriority(if (!beside) NotificationCompat.PRIORITY_HIGH else if (mode == SoundMode.Notification) NotificationCompat.PRIORITY_DEFAULT else NotificationCompat.PRIORITY_LOW).setDefaults(if (mode == SoundMode.Notification) NotificationCompat.DEFAULT_SOUND else 0)
            .addAction(0, "Snooze", alarm(context, id, ACT_SNOOZE)).addAction(0, "Done", alarm(context, id, ACT_DONE))
            .setContentIntent(open).setAutoCancel(true).apply { if (own != null && Build.VERSION.SDK_INT < 26) setSound(own) }.build()
        manager.cancel(id.hashCode()) // one still shown would only be updated, which neither alerts nor opens the screen
        ReminderSound.fire(context, sound, id, found.optString("label"), note, { ReminderAudio.plain(context, store) }, AlarmActivity.intent(context, id, found.optString("label"))) { manager.notify(id.hashCode(), note) }
        // Its own alarm, so opening the app or setting the next time of a repeating one does not drop it.
        if (count < RINGS) schedule(context, id, System.currentTimeMillis() + AGAIN_MS, ACT_AGAIN, count + 1) else cancelAgain(context, id)
        if (!repeating && !snooze && !again) store.change(id) { it.put("rang", 1) }
    }

    /** Goes up once a Snooze or Done is saved, so an open screen reads the entries again (Decision 939). */
    var changes by mutableIntStateOf(0)
        private set

    /** Rings again in 10 minutes. The series of a repeating reminder is not touched (Decision 99). */
    fun snooze(context: Context, store: Store, id: String) {
        val until = System.currentTimeMillis() + SNOOZE_MS
        store.change(id) { it.put("snoozed_until", until) }
        cancelAgain(context, id)
        ReminderSound.answered(context, id)
        dismiss(context, id)
        AlarmActivity.closeFor(id)
        schedule(context, id, until, ACT_WAKE)
        changes++
    }

    /** A one-off is finished; a repeating reminder is done for this time only and keeps recurring (Decision 108). */
    fun done(context: Context, store: Store, id: String) {
        val repeating = store.alone { store.get(id) }?.rule() != null
        store.change(id) { e ->
            e.remove("snoozed_until")
            val now = System.currentTimeMillis()
            if (!repeating) e.put("completed_at", now)
            // Each closed time of a series is kept, as the backup's `reminder_log` (current app, Decision 357).
            else RepeatKit.lastAtOrBefore(e.time("fire_at"), e.rule(), now)?.let { due ->
                val log = e.optJSONArray("reminder_log") ?: JSONArray()
                if ((0 until log.length()).none { log.getJSONObject(it).optLong("due_at") == due }) e.put("reminder_log", log.put(JSONObject().put("due_at", due).put("closed_at", now)))
            }
        }
        cancelAgain(context, id)
        ReminderSound.answered(context, id)
        dismiss(context, id)
        AlarmActivity.closeFor(id)
        arm(context, store, id)
        changes++
    }

    /** Changing the time or the repeat starts the reminder again: not done, not snoozed, not rung (src/js/app.js, Decision 836). */
    fun reset(context: Context, store: Store, id: String, at: Long, repeat: String?) {
        store.change(id) { e ->
            e.put("fire_at", at).put("repeat_rule", repeat ?: JSONObject.NULL)
            e.remove("completed_at"); e.remove("snoozed_until"); e.put("rang", 0)
        }
        cancelAgain(context, id)
        dismiss(context, id)
        arm(context, store, id)
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.data?.schemeSpecificPart
        val restart = intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED
        if (id == null && !restart) return
        val pending = goAsync()
        Thread {
            try {
                val store = Store(context)
                when {
                    id == null -> { Reminders.restore(context, store); DueAlerts.sync(context, store) }
                    intent.action == ACT_DUE -> DueAlerts.ring(context, store, id.substringBefore(':'))
                    intent.action == ACT_SNOOZE -> Reminders.snooze(context, store, id)
                    intent.action == ACT_DONE -> Reminders.done(context, store, id)
                    intent.action == ACT_WAKE -> Reminders.ring(context, store, id, snooze = true)
                    intent.action == ACT_AGAIN -> Reminders.ring(context, store, id, count = intent.getIntExtra("count", RINGS))
                    else -> Reminders.ring(context, store, id)
                }
            } catch (e: Exception) { // the store could not be opened; the app says so when next opened
            } finally { pending.finish() }
        }.start()
    }
}
