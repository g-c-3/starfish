package com.arkly.next

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.arkly.next.store.Store
import com.arkly.next.store.UpcomingAlerts
import org.json.JSONObject

const val ACT_DUE = "com.arkly.next.DUE" // the due-day alarm of an Upcoming money entry

// One alarm per open Upcoming entry made here, on its due day (Decision 851). Only entries made here carry "trial_alarm": imported ones
// still notify in the current app (Decision 832). The alarms are put in step with the stored entries as a whole, as src/js/upcomingnotify.js does.
object DueAlerts {
    private const val PREFS = "arkly_due"
    private const val ARMED = "armed" // the ids that have an alarm now, so a changed, done or deleted entry never leaves one behind

    private fun alarm(context: Context, id: String) = PendingIntent.getBroadcast(context, 0,
        Intent(context, ReminderReceiver::class.java).setAction(ACT_DUE).setData(Uri.parse("arkly:$id:due")), // the id only; no text leaves the store
        PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0))

    private fun mine(e: JSONObject) = e.optString("type") == "money" && e.optInt("trial_alarm") == 1 && e.isNull("deleted_at") &&
        e.optInt("is_private") == 0 && !e.isNull("money_json")

    /** Drops the earlier alarms and sets those the stored entries want now. Call after any change to an Upcoming entry, and after a restart or update. */
    fun sync(context: Context, store: Store) {
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.getStringSet(ARMED, emptySet()).orEmpty().forEach { alarms.cancel(alarm(context, it)) }
        val rows = mutableListOf<Pair<String, JSONObject>>()
        store.each { id, e -> if (mine(e)) runCatching { JSONObject(e.optString("money_json")) }.getOrNull()?.let { rows.add(id to it) } }
        val wanted = UpcomingAlerts.alerts(rows, System.currentTimeMillis())
        prefs.edit().putStringSet(ARMED, wanted.map { it.id }.toSet()).commit() // saved first: an interruption below leaves ids that are cancelled next time
        wanted.forEach {
            if (Build.VERSION.SDK_INT >= 23) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, it.at, alarm(context, it.id))
            else alarms.setExact(AlarmManager.RTC_WAKEUP, it.at, alarm(context, it.id))
        }
    }

    /** The alarm went off: the entry is read again, so one done, deleted or switched off meanwhile stays quiet. */
    fun ring(context: Context, store: Store, id: String) {
        val e = store.alone { store.get(id) }?.takeIf { mine(it) } ?: return
        val (title, body) = UpcomingAlerts.text(runCatching { JSONObject(e.optString("money_json")) }.getOrNull() ?: return) ?: return
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel("money_due", "Payments due", NotificationManager.IMPORTANCE_HIGH))
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java),
            if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0)
        val note = NotificationCompat.Builder(context, "money_due").setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(title).setContentText(body).setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_SOUND).setContentIntent(open).setAutoCancel(true).build()
        manager.notify("$id:due".hashCode(), note)
    }
}
