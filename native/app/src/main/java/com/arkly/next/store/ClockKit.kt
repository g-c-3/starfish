package com.arkly.next.store

import java.util.Calendar

// The time said in a reminder's words (Decision 911), pure JVM. A number is read as a time when it has am or pm, follows "at", or
// follows "remind", "reminder" or "reminders" written as 7.30, 7:30, 730 or 1730. The day and the am-or-pm guess are the current app's (src/js/intents.js).
object ClockKit {
    /** [days] from today: 0 or 1. */
    class Said(val hour: Int, val minute: Int, val days: Int)

    private const val END = "(?!\\d|[.,:]\\d)"
    private const val TIME = "(\\d{1,2})(?:[.:]?(\\d{2}))?$END"
    private const val HALF = "\\s?([ap])\\.?m\\.?(?![a-z])"
    private val WAYS = listOf(
        "(?<![\\d.,:])(\\d{1,2})(?:[.:]?(\\d{2}))?$HALF",
        "\\bat\\s+$TIME",
        "\\bremind(?:ers?)?(?:\\s+me)?\\s+(\\d{1,2})[.:]?(\\d{2})$END",
    ).map { Regex(it, RegexOption.IGNORE_CASE) }

    fun find(text: String, now: Long): Said? {
        // The surest way of saying it wins; within it, the first that is a time of day.
        val found = WAYS.firstNotNullOfOrNull { way ->
            way.findAll(text).firstOrNull { it.groupValues[1].toInt() <= 23 && (it.groupValues[2].toIntOrNull() ?: 0) <= 59 }
        } ?: return null
        var hour = found.groupValues[1].toInt()
        val minute = found.groupValues[2].toIntOrNull() ?: 0
        val half = found.groupValues.getOrNull(3)?.lowercase().orEmpty()
        if (half == "p" && hour < 12) hour += 12
        if (half == "a" && hour == 12) hour = 0 // "17.30 am" stays 17:30
        val tomorrow = text.contains(Regex("\\btomorrow\\b", RegexOption.IGNORE_CASE))
        val named = tomorrow || text.contains(Regex("\\b(today|tonight)\\b", RegexOption.IGNORE_CASE))
        fun at(h: Int) = Calendar.getInstance().apply {
            timeInMillis = now; if (tomorrow) add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, h); set(Calendar.MINUTE, minute); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        // Without am or pm, 1 to 7 already past means the evening.
        if (half.isEmpty() && hour in 1..7 && at(hour) < now) hour += 12
        return Said(hour, minute, if (tomorrow || (!named && at(hour) < now)) 1 else 0)
    }
}
