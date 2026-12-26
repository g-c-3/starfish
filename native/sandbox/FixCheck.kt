// Compares FixKit with the output of the current app's locfix.js. Argument: the file fix-fixtures.mjs wrote.
import com.arkly.next.store.FixKit
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Locale
import kotlin.math.abs

fun main(args: Array<String>) {
    Locale.setDefault(Locale.US)
    var failed = 0
    var total = 0
    fun check(name: String, ok: Boolean) { total++; if (!ok) { if (failed < 10) println("FAIL $name"); failed++ } }
    fun near(a: Double, b: Double) = abs(a - b) < 1e-9
    fun vec(a: JSONArray) = DoubleArray(3) { a.getDouble(it) }
    val want = JSONObject(File(args[0]).readText())
    val walks = want.getJSONArray("walks")
    for (w in 0 until walks.length()) {
        var track = FixKit.Track()
        val steps = walks.getJSONArray(w)
        for (i in 0 until steps.length()) {
            val s = steps.getJSONObject(i)
            val f = s.getJSONObject("fix")
            track = track.add(FixKit.Fix(f.getDouble("lat"), f.getDouble("lng"), f.getDouble("acc")), s.getLong("now"))
            val e = s.getJSONObject("est")
            val got = track.est!!
            check("walk $w/$i estimate", near(got.lat, e.getDouble("lat")) && near(got.lng, e.getDouble("lng")) && near(got.acc, e.getDouble("acc")) && got.t == e.getLong("t"))
            check("walk $w/$i ring", FixKit.ring(got, track.trail) == s.getInt("ring"))
        }
    }
    val words = want.getJSONArray("words")
    for (i in 0 until words.length()) {
        val c = words.getJSONObject(i)
        val m = c.getDouble("m")
        check("meters $m ${FixKit.meters(m)}", FixKit.meters(m) == c.getString("meters"))
        check("accuracy $m ${FixKit.accWords(m)}", FixKit.accWords(m) == c.getString("acc"))
        check("quality $m", FixKit.quality(m).second == c.getString("quality"))
    }
    val headings = want.getJSONArray("headings")
    for (i in 0 until headings.length()) {
        val c = headings.getJSONObject(i)
        val h = FixKit.heading(vec(c.getJSONArray("x")), vec(c.getJSONArray("y")), vec(c.getJSONArray("z")), c.getInt("angle"))
        check("heading $i", near(Math.sin(h), Math.sin(c.getDouble("h"))) && near(Math.cos(h), Math.cos(c.getDouble("h"))))
    }
    val settle = want.getJSONArray("settle")
    for (n in 0 until settle.length()) {
        val compass = FixKit.Compass()
        val steps = settle.getJSONArray(n)
        for (i in 0 until steps.length()) {
            val s = steps.getJSONObject(i)
            val got = compass.add(s.getDouble("now"), s.getDouble("h"))
            check("settle $n/$i", if (s.isNull("out")) got == null else got != null && near(got, s.getDouble("out")))
        }
    }
    println(if (failed == 0) "all $total checks passed" else "$failed of $total failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
