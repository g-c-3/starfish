// Compares MapKit with the current app's mapprov.js, and checks the tile box and the saved bundle. Argument: map-fixtures.mjs's file.
import com.arkly.next.store.MapKit
import org.json.JSONObject
import java.io.File
import kotlin.math.abs

fun main(args: Array<String>) {
    var failed = 0
    var total = 0
    fun check(name: String, ok: Boolean) { total++; if (!ok) { if (failed < 10) println("FAIL $name"); failed++ } }
    val want = JSONObject(File(args[0]).readText())
    val presets = want.getJSONArray("presets")
    check("preset count", presets.length() == MapKit.PRESETS.size)
    for (i in 0 until presets.length()) {
        val w = presets.getJSONObject(i)
        val p = MapKit.PRESETS[i]
        check("preset $i", p.name == w.getString("name") && p.site == w.getString("site") && p.where == w.getString("where") && p.template == w.getString("tpl"))
    }
    check("limits", MapKit.CAP == want.getInt("cap") && MapKit.KEEP_MS == want.getInt("days") * 86_400_000L && MapKit.START_Z == want.getDouble("start"))
    val problems = want.getJSONArray("problems")
    for (i in 0 until problems.length()) {
        val c = problems.getJSONObject(i)
        check("template ${c.getString("tpl")}", MapKit.problem(c.getString("tpl"), c.getString("key")) == c.getString("out"))
    }
    val urls = want.getJSONArray("urls")
    for (i in 0 until urls.length()) {
        val c = urls.getJSONObject(i)
        check("url ${c.getString("key")}", MapKit.url(c.getString("tpl"), c.getString("key"), 16, 46800, 30600) == c.getString("out"))
    }
    val points = want.getJSONArray("points")
    for (i in 0 until points.length()) {
        val c = points.getJSONObject(i)
        val (x, y) = MapKit.position(c.getDouble("lat"), c.getDouble("lng"), c.getInt("z"))
        check("position $i", abs(x - c.getDouble("x")) < 1e-7 && abs(y - c.getDouble("y")) < 1e-7)
    }
    // Every part of the box that lies on the world is covered, by tiles that reach into it.
    val random = java.util.Random(5)
    for (n in 0 until 2000) {
        val lat = random.nextDouble() * 160 - 80
        val lng = random.nextDouble() * 360 - 180
        val z = 3 + random.nextInt(17)
        val width = 280.0 + random.nextInt(500)
        val height = minOf(width, 420.0)
        val places = MapKit.visible(lat, lng, z, width, height)
        val (px, py) = MapKit.position(lat, lng, z)
        for (k in 0 until 20) {
            val x = (random.nextDouble() - 0.5) * width
            val y = (random.nextDouble() - 0.5) * height
            if (py + y / 256 < 0 || py + y / 256 >= (1 shl z)) continue
            check("covered $lat $lng $z $width", places.any { x >= it.left && x < it.left + 256 && y >= it.top && y < it.top + 256 })
        }
        check("all in view", places.all { it.left < width / 2 && it.left + 256 > -width / 2 && it.top < height / 2 && it.top + 256 > -height / 2 && it.x in 0 until (1 shl z) })
    }
    val none = MapKit.Provider("", "")
    val a = MapKit.Provider("https://a/{z}/{x}/{y}", "")
    val bad = MapKit.Provider("http://a", "")
    check("none", MapKit.arrange(none, none).problem == "The template must start with https://")
    check("first", MapKit.arrange(a, none).let { it.problem == "" && it.providers == listOf(a) && !it.moved })
    check("second moves", MapKit.arrange(none, a).let { it.providers == listOf(a) && it.moved })
    check("two", MapKit.arrange(a, a).let { it.providers.size == 2 && !it.moved })
    check("bad second", MapKit.arrange(a, bad).problem == "Provider 2: The template must start with https://")
    val now = 100L * 86_400_000
    var bundle = MapKit.Bundle(1.0, 2.0)
    for (i in 0..MapKit.CAP + 5) bundle = bundle.add("16/$i/1", MapKit.Tile(if (i == 0) now - MapKit.KEEP_MS - 1 else now, byteArrayOf(i.toByte(), 2)))
    check("cap", bundle.tiles.size == MapKit.CAP)
    check("kept once", bundle.add("16/1/1", MapKit.Tile(now, byteArrayOf(9))) === bundle)
    val back = MapKit.Bundle.read(bundle.bytes())
    check("round trip", back.lat == 1.0 && back.lng == 2.0 && back.tiles.keys == bundle.tiles.keys && back.tiles.all { it.value.data.contentEquals(bundle.tiles.getValue(it.key).data) && it.value.savedAt == bundle.tiles.getValue(it.key).savedAt })
    check("old dropped", back.current(1.0, 2.0, now).tiles.size == MapKit.CAP - 1)
    check("moved place dropped", back.current(1.0, 2.1, now).tiles.isEmpty())
    check("cut file refused", runCatching { MapKit.Bundle.read(bundle.bytes().copyOf(60)) }.isFailure)
    check("plain id", MapKit.tilesFile(1, "3f2a-b_c") == "map-tiles-1-3f2a-b_c")
    check("odd id", MapKit.tilesFile(2, "../x").let { '/' !in it && '.' !in it && it.length == "map-tiles-2-".length + 64 })
    println(if (failed == 0) "all $total checks passed" else "$failed of $total failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
