// ClockKit.kt: the owner's nine forms, words that are no time, and the current app on the forms both read (clock-fixtures.mjs).
import com.arkly.next.store.ClockKit
import java.io.File
import java.util.Calendar
import org.json.JSONArray

fun main(args: Array<String>) {
    var failed = 0
    fun fail(text: String) { if (failed < 6) println("FAIL $text"); failed++ }
    val dawn = Calendar.getInstance().apply { set(2026, 11, 25, 6, 0, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis
    fun said(text: String, now: Long = dawn) = ClockKit.find(text, now)?.let { "%02d:%02d+%d".format(it.hour, it.minute, it.days) }
    val want = listOf(
        "Remind 7.30" to "07:30+0", "Remind 730" to "07:30+0", "Remind 1730" to "17:30+0", "Remind 730am" to "07:30+0",
        "Remind at 730am" to "07:30+0", "Remind at 7.30 am" to "07:30+0", "Remind at 7.30am" to "07:30+0", "Remind at 17.30 am" to "17:30+0",
        "Remind at 1730" to "17:30+0", "remind me at 5" to "17:00+0", "call at 5 p.m. tomorrow" to "17:00+1", "meet 5pm" to "17:00+0",
        "remind 0900" to "09:00+0", "remind me to pay 1500 at 6.15pm" to "18:15+0",
        "Reminder 730" to "07:30+0", "Reminders 1730" to "17:30+0", "reminder me 7:30" to "07:30+0", "Reminder at 7.30am" to "07:30+0", "reminded 730 people" to null,
        "pay 1730 to Ravi" to null, "remind me to buy 2 eggs" to null, "remind at 2599" to null, "remind 7.305" to null,
        "bill of 12.50" to null, "5 among friends" to null, "room 101" to null,
    )
    for ((text, w) in want) if (said(text) != w) fail("'$text' got ${said(text)} want $w")
    // Past on that day: morning hours turn to the evening, others to tomorrow.
    val late = dawn + 4 * 3600_000L // 10:00
    for ((text, w) in listOf("remind 7.30" to "19:30+0", "remind 730am" to "07:30+1", "remind at 9" to "09:00+1")) if (said(text, late) != w) fail("late '$text' got ${said(text, late)} want $w")
    val cases = JSONArray(File(args[0]).readText())
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val s = ClockKit.find(c.getString("text"), c.getLong("now"))
        val at = s?.let { Calendar.getInstance().apply { timeInMillis = c.getLong("now"); add(Calendar.DAY_OF_YEAR, it.days); set(Calendar.HOUR_OF_DAY, it.hour); set(Calendar.MINUTE, it.minute); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis }
        if (at != c.getLong("at")) fail("'${c.getString("text")}' now ${c.getLong("now")} got $at want ${c.getLong("at")}")
    }
    println(if (failed == 0) "${want.size + 3} phrases and ${cases.length()} cases passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
