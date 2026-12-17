package com.arkly.next

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.arkly.next.store.Store
import org.json.JSONObject
import java.util.UUID

// Only reminders made here carry "trial_alarm": imported ones still ring in the current app (Decision 832).
object Reminders {
    fun save(context: Context, store: Store, text: String, at: Long): String {
        val id = UUID.randomUUID().toString()
        val now = System.currentTimeMillis()
        store.put(id, JSONObject().put("id", id).put("type", "reminder").put("_category", "reminders")
            .put("label", text.lineSequence().first().take(60)).put("body_text", text).put("fire_at", at)
            .put("is_private", 0).put("replied", 1).put("created_at", now).put("updated_at", now).put("trial_alarm", 1))
        schedule(context, id, at)
        return id
    }

    private fun alarm(context: Context, id: String) = PendingIntent.getBroadcast(context, 0,
        Intent(context, ReminderReceiver::class.java).setData(Uri.parse("arkly:$id")), // the id only; no text leaves the store
        PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0))

    private fun schedule(context: Context, id: String, at: Long) {
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        if (Build.VERSION.SDK_INT >= 23) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(context, id))
        else alarms.setExact(AlarmManager.RTC_WAKEUP, at, alarm(context, id))
    }

    /** After a restart or update: future alarms are set again, and one missed meanwhile rings now. */
    fun restore(context: Context, store: Store) {
        val waiting = mutableListOf<Pair<String, Long>>()
        store.each { id, e -> if (e.optInt("trial_alarm") == 1 && e.optInt("rang") == 0 && e.isNull("deleted_at")) waiting.add(id to e.optLong("fire_at")) }
        waiting.forEach { (id, at) -> if (at > System.currentTimeMillis()) schedule(context, id, at) else ring(context, store, id) }
    }

    fun ring(context: Context, store: Store, id: String) {
        var entry: JSONObject? = null
        store.each { key, e -> if (key == id) entry = e }
        val found = entry?.takeIf { it.isNull("deleted_at") } ?: return
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel("reminders", "Reminders", NotificationManager.IMPORTANCE_HIGH))
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java),
            if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0)
        manager.notify(id.hashCode(), NotificationCompat.Builder(context, "reminders")
            .setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle(found.optString("label"))
            .setPriority(NotificationCompat.PRIORITY_HIGH).setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(open).setAutoCancel(true).build())
        store.put(id, found.put("rang", 1))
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
                if (id != null) Reminders.ring(context, store, id) else Reminders.restore(context, store)
            } catch (e: Exception) { // the store could not be opened; the app says so when next opened
            } finally { pending.finish() }
        }.start()
    }
}
