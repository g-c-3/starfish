package com.arkly.next.store

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.TimeZone

// The Reminder list's tabs and date headings (current app: reminderTabItems, dategroup.js; Decision 937). Pure JVM.
object ReminderTabKit {
    val TABS = listOf("All", "Upcoming", "Completed")

    class Rem(val fireAt: Long, val rule: String?, val completedAt: Long, val snoozed: Long, val savedAt: Long, val log: List<Pair<Long, Long>> = emptyList()) // log: due, closed

    /** One row: the reminder at [index]; [at] orders it; [due] and [at] name a closed occurrence when [due] is set. */
    class Row(val index: Int, val at: Long, val due: Long? = null)

    fun status(r: Rem, now: Long) = when {
        r.completedAt > 0 -> "done"
        r.snoozed > now -> "snoozed"
        r.rule == null && r.fireAt in 1..now -> "fired"
        else -> "upcoming"
    }

    private fun finished(r: Rem, now: Long) = status(r, now).let { it == "done" || it == "fired" }

    fun rows(list: List<Rem>, tab: String, now: Long): List<Row> = when (tab) {
        "Upcoming" -> list.indices.filter { !finished(list[it], now) }.map { Row(it, RepeatKit.nextDue(list[it].fireAt, list[it].rule, now)) }.sortedBy { it.at }
        "Completed" -> (list.indices.filter { finished(list[it], now) }.map { Row(it, if (list[it].completedAt > 0) list[it].completedAt else list[it].fireAt) } +
            list.indices.flatMap { i -> list[i].log.map { Row(i, it.second, it.first) } }).sortedByDescending { it.at }
        else -> list.indices.map { Row(it, list[it].savedAt) }.sortedByDescending { it.at }
    }

    /** The row's line, worded as the current app's. */
    fun line(r: Rem, row: Row, now: Long, date: (Long) -> String): String {
        val repeats = if (r.rule == null) "" else RepeatKit.label(r.rule).lowercase()
        val parts = if (row.due != null) listOf("Done " + date(row.at), "Was due " + date(row.due), repeats)
        else if (r.completedAt > 0) listOf("Done " + date(r.completedAt), if (r.fireAt > 0) "Was due " + date(r.fireAt) else "", repeats)
        else listOf(when (status(r, now)) { "snoozed" -> "Snoozed until " + date(r.snoozed); "fired" -> "Fired " + date(r.fireAt); else -> "Due " + date(RepeatKit.nextDue(r.fireAt, r.rule, now)) }, repeats)
        return parts.filter { it.isNotEmpty() }.joinToString(" · ")
    }

    fun done(r: Rem, row: Row, now: Long) = row.due != null || finished(r, now)

    /** The date a row is headed by in [tab]: a snoozed upcoming one goes by its snooze. */
    fun headDate(r: Rem, row: Row, tab: String, now: Long) = if (tab == "Upcoming" && r.snoozed > now) r.snoozed else row.at

    private fun dayNo(c: Calendar): Long = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
        clear(); set(c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH))
    }.timeInMillis / 86_400_000L

    private fun at(ms: Long) = Calendar.getInstance().apply { timeInMillis = ms }

    /** Today, Tomorrow, This Week … forward for Upcoming; Today, Yesterday, This Week … back otherwise. Weeks start on Sunday. */
    fun heading(ms: Long, now: Long, forward: Boolean): String {
        if (ms == 0L) return ""
        val t = at(now)
        val today = dayNo(t)
        val day = dayNo(at(ms))
        val weekday = t.get(Calendar.DAY_OF_WEEK) - 1
        fun month(from: Int, end: Boolean) = dayNo(at(now).apply { set(Calendar.DAY_OF_MONTH, 1); add(Calendar.MONTH, from); if (end) set(Calendar.DAY_OF_MONTH, getActualMaximum(Calendar.DAY_OF_MONTH)) })
        val name = SimpleDateFormat("MMMM yyyy").format(Date(ms))
        if (forward) {
            val week = today + 6 - weekday
            return when {
                day <= today -> "Today"
                day == today + 1 -> "Tomorrow"
                day <= week -> "This Week"
                week != month(0, true) && day <= week + 7 -> "Next Week"
                day <= month(0, true) -> "This Month"
                day <= month(1, true) -> "Next Month"
                else -> name
            }
        }
        val week = today - weekday
        val first = month(0, false)
        val d = minOf(day, today)
        return when {
            d >= today -> "Today"
            d == today - 1 -> "Yesterday"
            d >= week -> "This Week"
            week != first && d >= week - 7 -> "Last Week"
            d >= first -> "This Month"
            d >= month(-1, false) -> "Last Month"
            else -> name
        }
    }
}
