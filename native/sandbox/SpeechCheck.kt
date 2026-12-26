// Compares SpeechKit with the current app's dictation code. Argument: the file speech-fixtures.mjs wrote.
import com.arkly.next.store.SpeechKit
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    var total = 0
    fun check(name: String, ok: Boolean) { total++; if (!ok) { if (failed < 10) println("FAIL $name"); failed++ } }
    fun list(a: JSONArray) = List(a.length()) { a.getString(it) }
    val want = JSONObject(File(args[0]).readText())
    check("languages", SpeechKit.LANGS == list(want.getJSONArray("langs")))
    val starts = want.getJSONArray("starts")
    for (i in 0 until starts.length()) {
        val c = starts.getJSONObject(i)
        check("start $c", SpeechKit.start(list(c.getJSONArray("recent")), list(c.getJSONArray("phone"))) == c.getString("out"))
    }
    val runs = want.getJSONArray("runs")
    for (n in 0 until runs.length()) {
        val rounds = SpeechKit.Rounds()
        var now = 0L
        rounds.began(now)
        val events = runs.getJSONArray(n)
        for (i in 0 until events.length()) {
            val e = events.getJSONObject(i)
            val how = e.getString("e")
            if (how == "stop") { rounds.active = false; continue }
            now += e.getLong("after")
            if (e.getBoolean("heard")) rounds.heard()
            val next = if (how == "ended") rounds.ended(now) else rounds.failed(how)
            val got = when (next) { is SpeechKit.Next.Again -> "again"; is SpeechKit.Next.Later -> "later"; is SpeechKit.Next.Stop -> "stop" }
            check("run $n/$i $how $got", got == e.getString("next"))
            if (next is SpeechKit.Next.Stop) check("run $n/$i reason ${next.reason}", next.reason == e.getString("reason"))
            if (next is SpeechKit.Next.Later) now += SpeechKit.RETRY_MS
            rounds.began(now)
        }
    }
    check("insert at end", SpeechKit.insert("one", 3, 3, "two", false) == ("one two" to 7))
    check("insert after space", SpeechKit.insert("one ", 4, 4, "two", true) == ("one two\n" to 8))
    check("insert at start", SpeechKit.insert("", 0, 0, "two", false) == ("two" to 3))
    check("insert over selection", SpeechKit.insert("a bad day", 5, 2, "good", false) == ("a good day" to 6))
    check("silence", SpeechKit.reason(6) == null && SpeechKit.reason(7) == null)
    check("reasons", listOf(1, 2, 4, 11, 12, 13, 9, 8, 3, 5).map { SpeechKit.reason(it) } == listOf("network", "network", "network", "network", "language", "language", "permission", "busy", "other", "other"))
    check("names", listOf("ta-IN", "en-US", "zh-CN", "yue-Hant-HK", "es-MX").map(SpeechKit::name) == listOf("Tamil", "English (US)", "Chinese (Mandarin, Simplified)", "Cantonese (Hong Kong)", "Spanish (Mexico)"))
    check("own names", SpeechKit.ownName("en-US") == "" && SpeechKit.ownName("ta-IN") == "தமிழ்")
    println(if (failed == 0) "all $total checks passed" else "$failed of $total failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
