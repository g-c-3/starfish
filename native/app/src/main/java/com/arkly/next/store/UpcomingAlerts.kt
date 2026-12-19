package com.arkly.next.store

import org.json.JSONObject
import java.util.Calendar

// The due-day notification of an Upcoming entry, pure JVM: the rules of src/js/upcomingnotify.js (Decision 851).
// One alert per open entry, at 9:00 local on its due day. The text names the entry, never the amount.
object UpcomingAlerts {
    const val ALERT_HOUR = 9
    const val MAX = 60 // as MAX_UPCOMING in src/js/notifications.js

    class Alert(val id: String, val at: Long, val title: String, val body: String)

    private fun JSONObject.num(k: String) = if (isNull(k)) 0L else optLong(k)

    /** Title and body for an open Upcoming entry that notifies; null for a done one, one switched off, one without a due day, or any other kind. */
    fun text(d: JSONObject): Pair<String, String>? {
        val kind = if (d.isNull("kind")) "" else d.optString("kind")
        if (!MoneyKit.isUpcoming(kind) || d.num("doneAt") != 0L || d.num("due") == 0L || d.opt("notify") == false) return null
        val person = if (d.isNull("person")) "" else d.optString("person")
        return (if (kind == "topay") "Payment due" else "Receipt due") to person.ifEmpty { "Due today" }
    }

    fun at(due: Long): Long = Calendar.getInstance().apply { timeInMillis = due; set(Calendar.HOUR_OF_DAY, ALERT_HOUR); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis

    /** rows: entry id and details. The alerts whose time is still ahead, soonest first, at most [MAX]. */
    fun alerts(rows: List<Pair<String, JSONObject>>, now: Long): List<Alert> =
        rows.mapNotNull { (id, d) ->
            val (title, body) = text(d) ?: return@mapNotNull null
            val at = at(d.getLong("due"))
            if (at <= now) null else Alert(id, at, title, body)
        }.sortedBy { it.at }.take(MAX)
}
