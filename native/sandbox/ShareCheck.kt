// Compares ShareKit with the current app's share texts. Argument: the file share-fixtures.mjs wrote.
import com.arkly.next.store.ShareKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    val root = JSONObject(File(args[0]).readText())
    val cases = root.getJSONArray("cases")
    for (k in 0 until cases.length()) {
        val c = cases.getJSONObject(k)
        val got = ShareKit.text(c.getJSONObject("entry"), { "D$it" }, { "T$it" }, root.getLong("now"))
        val want = if (c.isNull("text")) null else c.getString("text")
        if (got != want) { if (failed < 5) println("FAIL $k ${c.getJSONObject("entry")} got=$got want=$want"); failed++ }
    }
    println(if (failed == 0) "all ${cases.length()} checks passed" else "$failed of ${cases.length()} failed")
}
