// Compares GeoKit with the output of the current app's geoparse.js. Argument: the file geo-fixtures.mjs wrote.
import com.arkly.next.store.GeoKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    fun check(name: String, ok: Boolean) { if (!ok) { println("FAIL $name"); failed++ } }
    val want = JSONObject(File(args[0]).readText())
    val cases = want.getJSONArray("cases")
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val r = GeoKit.parse(c.getString("text"))
        val name = "'${c.getString("text")}'"
        when {
            c.getBoolean("ok") -> check(name, r is GeoKit.Result.Found && r.lat == c.getDouble("lat") && r.lng == c.getDouble("lng") && r.name == c.getString("name"))
            c.has("short") -> check(name, r is GeoKit.Result.Short && r.url == c.getString("short"))
            else -> check(name, r is GeoKit.Result.Bad && r.message == c.getString("error").ifEmpty { GeoKit.ENTER } && r.empty == c.getBoolean("empty"))
        }
    }
    val text = want.getJSONArray("text")
    for (i in 0 until text.length()) {
        val c = text.getJSONObject(i)
        check("degrees ${c.getDouble("lat")}", GeoKit.degrees(c.getDouble("lat"), c.getDouble("lng")) == c.getString("degrees"))
        check("decimal ${c.getDouble("lat")}", GeoKit.decimal(c.getDouble("lat"), c.getDouble("lng")) == c.getString("decimal"))
    }
    println(if (failed == 0) "all ${cases.length() + text.length() * 2} checks passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
