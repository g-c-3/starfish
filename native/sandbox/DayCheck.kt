// The calendar picker's days against whole days from today (Decision 853), in zones with and without a daylight saving change.
import com.arkly.next.store.DayKit
import java.util.Calendar
import java.util.TimeZone

fun main() {
    var failed = 0; var n = 0
    fun check(name: String, ok: Boolean) { n++; if (!ok) { failed++; println("FAIL $name") } }
    val zones = listOf("Asia/Kolkata", "America/Los_Angeles", "Europe/London", "Australia/Lord_Howe", "Pacific/Auckland", "Pacific/Apia", "America/Sao_Paulo")
    for (z in zones) {
        TimeZone.setDefault(TimeZone.getTimeZone(z))
        for (start in listOf(1767225600000L, 1774000000000L, 1792000000000L, 1796000000000L, 1804000000000L)) for (hourShift in listOf(0, 1, 6, 12, 23)) {
            val now = start + hourShift * 3600000L
            for (k in -5..800) {
                val utc = DayKit.utcOfDay(k, now)
                val want = Calendar.getInstance().apply { timeInMillis = now; add(Calendar.DAY_OF_YEAR, k) }
                val got = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = utc }
                check("$z $now $k date", got.get(Calendar.YEAR) == want.get(Calendar.YEAR) && got.get(Calendar.DAY_OF_YEAR) == want.get(Calendar.DAY_OF_YEAR) && utc % 86400000L == 0L)
                check("$z $now $k back", DayKit.offsetOfUtc(utc, now) == k)
            }
        }
    }
    check("held", DayKit.held(0) == 1 && DayKit.held(7) == 1 && DayKit.held(8) == 7 && DayKit.held(15) == 7 && DayKit.held(16) == 30 && DayKit.held(100) == 30)
    println(if (failed == 0) "all $n checks passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
