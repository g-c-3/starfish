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
    val links = want.getJSONArray("links")
    for (i in 0 until links.length()) {
        val c = links.getJSONObject(i)
        val chain = c.getJSONObject("chain")
        val asked = ArrayList<String>()
        val r = GeoKit.resolve(c.getString("url")) { u ->
            asked.add(u)
            val a = chain.optJSONArray(u) ?: (if (u == "https://goo.gl/maps/abc") chain.optJSONArray("https://maps.app.goo.gl/abc") else null) ?: throw java.io.IOException("offline")
            GeoKit.Hop(a.getInt(0), a.getString(1))
        }
        val name = "link ${c.getString("url")} $chain"
        val sent = c.getJSONArray("asked")
        check("$name asked $asked", asked == List(sent.length()) { sent.getString(it) })
        if (c.getBoolean("ok")) check(name, r is GeoKit.Result.Found && r.lat == c.getDouble("lat") && r.lng == c.getDouble("lng") && r.name == c.getString("name"))
        else check(name, r is GeoKit.Result.Bad && r.message == c.getString("error").ifEmpty { GeoKit.ENTER })
    }
    // Stricter than the current app: these are never contacted.
    for (to in listOf("https://evil.com\\@google.com/x", "https://user@google.com/x", "https://google.com\\.evil.com/x")) {
        val asked = ArrayList<String>()
        GeoKit.resolve("https://maps.app.goo.gl/abc") { u -> asked.add(u); GeoKit.Hop(302, to) }
        check("refused $to", asked.size == 1)
    }
    println(if (failed == 0) "all ${cases.length() + text.length() * 2 + links.length() * 2 + 3} checks passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
