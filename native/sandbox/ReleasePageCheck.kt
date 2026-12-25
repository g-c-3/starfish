// ReleasePage.kt on the live page of the native trial release against the same release read from the API.
// Run with the two saved files: the page (releases/expanded_assets/native-trial) and the API's JSON for the tag.
import com.arkly.next.store.ReleasePage
import java.io.File
import org.json.JSONObject

fun main(args: Array<String>) {
    val got = ReleasePage.assets(File("/tmp/rel/page.html").readText())
    val json = JSONObject(File("/tmp/rel/api.json").readText()).getJSONArray("assets")
    val want = (0 until json.length()).map { json.getJSONObject(it) }.associateBy { it.getString("name") }
    var failed = 0
    if (got.map { it.name }.toSet() != want.keys) { println("FAIL names ${got.map { it.name }} want ${want.keys}"); failed++ }
    for (a in got) {
        val w = want[a.name] ?: continue
        if (a.url != w.getString("browser_download_url")) { println("FAIL url ${a.url}"); failed++ }
        if (Math.abs(a.size - w.getLong("size")) > maxOf(6000L, w.getLong("size") / 100)) { println("FAIL size ${a.name} ${a.size} want ${w.getLong("size")}"); failed++ }
    }
    if (ReleasePage.assets("<html>nothing here</html>").isNotEmpty()) failed++
    println(if (failed == 0 && got.isNotEmpty()) "${got.size} files passed" else "$failed failed")
    if (failed > 0 || got.isEmpty()) kotlin.system.exitProcess(1)
}
