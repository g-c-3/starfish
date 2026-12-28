// Compares SearchKit with the current app's substring search. Argument: the file search-fixtures.mjs wrote.
import com.arkly.next.store.SearchKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    val cases = JSONObject(File(args[0]).readText()).getJSONArray("cases")
    for (k in 0 until cases.length()) {
        val c = cases.getJSONObject(k)
        val got = SearchKit.matches(SearchKit.text(c.getString("label"), c.getString("body"), c.getString("description")), c.getString("query"))
        if (got != c.getBoolean("found")) { if (failed < 6) println("FAIL $k ${c}"); failed++ }
    }
    println(if (failed == 0) "all ${cases.length()} checks passed" else "$failed of ${cases.length()} failed")
}
