package com.arkly.next.store

import java.util.Calendar
import java.util.TimeZone

// Whole days between the phone's today and a day chosen in the calendar picker, which speaks UTC midnights (Decision 853). Pure JVM.
object DayKit {
    private fun field(c: Calendar, f: Int) = c.get(f)

    /** The picker's value for the day [offset] days from today: that local date at UTC midnight. */
    fun utcOfDay(offset: Int, now: Long): Long {
        val l = Calendar.getInstance().apply { timeInMillis = now; add(Calendar.DAY_OF_YEAR, offset) }
        return Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { clear(); set(field(l, Calendar.YEAR), field(l, Calendar.MONTH), field(l, Calendar.DAY_OF_MONTH)) }.timeInMillis
    }

    /** Days from today to the date the picker returned; the rounding absorbs a 23 or 25 hour day. */
    fun offsetOfUtc(utc: Long, now: Long): Int {
        val u = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = utc }
        fun midnight(c: Calendar) = c.apply { set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis
        val today = midnight(Calendar.getInstance().apply { timeInMillis = now })
        val picked = midnight(Calendar.getInstance().apply { clear(); set(field(u, Calendar.YEAR), field(u, Calendar.MONTH), field(u, Calendar.DAY_OF_MONTH)) })
        return Math.round((picked - today) / 86400000.0).toInt()
    }

    /** How many days one repeat of a held button moves: 1 at first, then a week, then a month. */
    fun held(repeats: Int) = when { repeats < 8 -> 1; repeats < 16 -> 7; else -> 30 }
}
