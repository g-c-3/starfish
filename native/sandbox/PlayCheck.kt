// The gliding play position against players that report their place coarsely, jittering and after a seek.
import com.arkly.next.store.PlayKit
import kotlin.math.abs

fun main() {
    var failed = 0
    var total = 0
    fun check(name: String, ok: Boolean) { total++; if (!ok) { if (failed < 10) println("FAIL $name"); failed++ } }
    val random = java.util.Random(7)
    for (coarse in listOf(1, 26, 100, 200)) for (run in 0 until 50) {
        var at = 0f // where the sound really is
        var shown = 0f
        val length = 20000f
        while (at < length) {
            val passed = 8f + random.nextInt(26) // frames from 8 to 33 ms
            at = minOf(length, at + passed)
            val real = (at.toInt() / coarse * coarse).toFloat() + random.nextInt(11) - 5
            val next = PlayKit.glide(shown, real, passed, length)
            check("never back $coarse $at", next >= shown)
            check("no jump $coarse $shown $next $passed", next - shown <= passed * 2 + 5)
            check("close $coarse $next $at", abs(next - at) <= coarse + 40)
            shown = next
        }
        check("ends $coarse $shown", shown >= length - coarse - 40)
    }
    check("seek forward", PlayKit.glide(1000f, 9000f, 16f, 20000f) == 9000f)
    check("seek back", PlayKit.glide(9000f, 1000f, 16f, 20000f) == 1000f)
    check("within length", PlayKit.glide(990f, 1005f, 16f, 1000f) == 1000f)
    check("no length", PlayKit.glide(0f, 0f, 16f, 0f) == 0f)
    check("state", PlayKit.read(PlayKit.write(PlayKit.State(1234, 65000))).let { it != null && it.place == 1234 && it.length == 65000 })
    check("bad state", listOf("", "5", "a b", "-1 9", "1 2 3").all { PlayKit.read(it) == null })
    check("resume", PlayKit.resume(5000, 20000) == 5000 && PlayKit.resume(19900, 20000) == 0 && PlayKit.resume(25000, 20000) == 0 && PlayKit.resume(0, 20000) == 0)
    check("ended", PlayKit.ended(20000, 20000) && PlayKit.ended(19700, 20000) && !PlayKit.ended(19000, 20000) && !PlayKit.ended(0, 0))
    check("file name", PlayKit.stateFile("ab-1") == "voice-at-ab-1" && '/' !in PlayKit.stateFile("../x"))
    println(if (failed == 0) "all $total checks passed" else "$failed of $total failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
