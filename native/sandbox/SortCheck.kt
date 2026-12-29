// Compares SortKit.byName with the current app's. Argument: the file sort-fixtures.mjs wrote. A JVM check: Android's Collator is its own.
import com.arkly.next.store.SortKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    val cases = JSONObject(File(args[0]).readText()).getJSONArray("cases")
    for (k in 0 until cases.length()) {
        val c = cases.getJSONObject(k)
        val got = SortKit.byName(c.getString("a"), c.getString("b"))
        if (got != c.getInt("order")) { if (failed < 6) println("FAIL $k $c got=$got"); failed++ }
    }
    println(if (failed == 0) "all ${cases.length()} checks passed" else "$failed of ${cases.length()} failed")
}
