package com.arkly.next.store

import java.util.Calendar
import java.util.TimeZone

// Repeat rules of the current app (src/js/reminders.js), pure JVM (Decision 836).
// Daily and weekly keep the local clock time across clock changes; monthly keeps the original day of month,
// clamped to short months.
object RepeatKit {
    private val UTC = TimeZone.getTimeZone("UTC")
    val RULES = listOf("daily" to "Daily", "weekly" to "Weekly", "monthly" to "Monthly")
    fun label(rule: String?) = RULES.firstOrNull { it.first == rule }?.let { "Repeats ${it.second.lowercase()}" } ?: "Does not repeat"

    /** The first `count` occurrences strictly after `after`, stepping from the original time. */
    fun nextOccurrences(fireAt: Long, rule: String?, after: Long, count: Int): List<Long> {
        if (rule == null || RULES.none { it.first == rule }) return emptyList()
        val s = Calendar.getInstance().apply { timeInMillis = fireAt }
        val out = mutableListOf<Long>()
        var n = 0
        while (out.size < count && n < 5000) {
            // Wall-clock arithmetic on a calendar without clock changes, then back to the phone's zone.
            val d = Calendar.getInstance(UTC).apply { clear(); set(s.get(Calendar.YEAR), s.get(Calendar.MONTH), 1) }
            if (rule == "monthly") {
                d.add(Calendar.MONTH, n)
                d.set(Calendar.DAY_OF_MONTH, minOf(s.get(Calendar.DAY_OF_MONTH), d.getActualMaximum(Calendar.DAY_OF_MONTH)))
            } else {
                d.set(Calendar.DAY_OF_MONTH, s.get(Calendar.DAY_OF_MONTH))
                d.add(Calendar.DAY_OF_MONTH, if (rule == "daily") n else 7 * n)
            }
            val t = wall(d.get(Calendar.YEAR), d.get(Calendar.MONTH), d.get(Calendar.DAY_OF_MONTH),
                s.get(Calendar.HOUR_OF_DAY), s.get(Calendar.MINUTE), s.get(Calendar.SECOND), s.get(Calendar.MILLISECOND))
            if (t > after) out.add(t)
            n++
        }
        return out
    }

    // A time the clock skips lands after the gap; a time it shows twice is the first one (as the current app's Date).
    private fun wall(y: Int, mo: Int, d: Int, h: Int, mi: Int, sec: Int, ms: Int): Long {
        val c = Calendar.getInstance().apply { clear(); set(y, mo, d, h, mi, sec); set(Calendar.MILLISECOND, ms) }
        val t = c.timeInMillis
        val zone = c.timeZone
        val now = zone.getOffset(t)
        val earlier = t - (zone.getOffset(t - 86_400_000L) - now)
        return if (earlier < t && earlier + zone.getOffset(earlier) == t + now) earlier else t
    }

    /** The latest occurrence at or before [t], or null when the series has not started: the one a Done closes. */
    fun lastAtOrBefore(fireAt: Long, rule: String?, t: Long): Long? {
        val per = when (rule) { "daily" -> 1; "weekly" -> 7; "monthly" -> 28; else -> return null }
        if (fireAt <= 0 || fireAt > t) return null
        val count = minOf(5000L, (t - fireAt) / (per * 86_400_000L) + 2).toInt()
        return nextOccurrences(fireAt, rule, fireAt - 1, count).lastOrNull { it <= t }
    }

    /** When a reminder is next due: its own time, or for a repeating one the next occurrence from now. */
    fun nextDue(fireAt: Long, rule: String?, now: Long): Long =
        if (rule == null || fireAt > now) fireAt else nextOccurrences(fireAt, rule, now, 1).firstOrNull() ?: fireAt

    /** The next time the alarm is to ring: the next occurrence of a repeating reminder; a one-off only if it has not rung and is ahead. */
    fun nextRing(fireAt: Long, rule: String?, rang: Boolean, now: Long): Long? =
        if (RULES.any { it.first == rule }) nextOccurrences(fireAt, rule, now + 1000, 1).firstOrNull()
        else if (!rang && fireAt > now) fireAt else null
}
