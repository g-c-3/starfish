// RenameKit.kt against src/js/balance.js renameAccountIn and the labels of src/js/money.js: the cases are made by rename-fixtures.mjs.
import com.arkly.next.store.RenameKit
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

// Field order does not matter; values do.
fun same(a: Any?, b: Any?): Boolean = when {
    a is JSONObject && b is JSONObject -> a.length() == b.length() && a.keys().asSequence().map { it.toString() }.all { b.has(it) && same(a.get(it), b.get(it)) }
    a is JSONArray && b is JSONArray -> a.length() == b.length() && (0 until a.length()).all { same(a.get(it), b.get(it)) }
    else -> a?.toString() == b?.toString()
}

fun main(args: Array<String>) {
    val cases = JSONArray(File(args[0]).readText())
    var failed = 0; var changed = 0
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val d = c.getJSONObject("d")
        val before = d.toString()
        val got = RenameKit.renameIn(d, c.getString("from"), "New Bank")
        val want = if (c.isNull("after")) null else c.getJSONObject("after")
        val label = if (got == null) c.getString("label") else RenameKit.labelAfter(c.getString("label"), d, got)
        if (got != null) changed++
        if (!(if (want == null) got == null else same(got, want)) || label != c.getString("labelAfter") || d.toString() != before) failed++
    }
    println(if (failed == 0) "all ${cases.length()} renames passed, $changed changed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
