// MoneyKit.openUpcoming against src/js/moneysettings.js openUpcoming: the cases are made by upcoming-fixtures.mjs.
import com.arkly.next.store.MoneyKit
import java.io.File
import org.json.JSONArray

fun main(args: Array<String>) {
    val cases = JSONArray(File(args[0]).readText())
    var failed = 0
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        val got = MoneyKit.openUpcoming(items).joinToString(",") { it.optString("n") }
        if (got != c.getString("want")) failed++
    }
    println(if (failed == 0) "all ${cases.length()} upcoming lists passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
