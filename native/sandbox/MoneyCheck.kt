// Compares MoneyKit with the output of the current app's money.js. Argument: the file money-fixtures.mjs wrote.
import com.arkly.next.store.MoneyKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    fun check(name: String, ok: Boolean) { println("${if (ok) "ok  " else "FAIL"} $name"); if (!ok) failed++ }
    val expected = JSONObject(File(args[0]).readText())
    val amounts = expected.getJSONArray("amounts")
    for (i in 0 until amounts.length()) {
        val a = amounts.getJSONObject(i)
        val want = if (a.isNull("minor")) null else a.getLong("minor")
        check("amount '${a.getString("text")}'", MoneyKit.parseAmount(a.getString("text"), dotGroups = false) == want)
    }
    val cases = expected.getJSONArray("cases")
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val inp = c.getJSONObject("input")
        val person = inp.optString("person")
        val d = MoneyKit.details(inp.getString("kind"), inp.getLong("amount"), inp.getString("category"), inp.getString("method"), person,
            inp.getLong("at"), if (inp.has("due")) inp.getLong("due") else null)
        check("summary ${inp.getString("kind")}", MoneyKit.summary(inp.getString("kind"), inp.getLong("amount"), person.trim(), inp.getString("category").trim()) == c.getString("summary"))
        val want = c.getJSONObject("json")
        check("json ${inp.getString("kind")}", want.keys().asSequence().map { it as String }.toSet() == d.keys().asSequence().map { it as String }.toSet() &&
            want.keys().asSequence().map { it as String }.all { k -> want.get(k).toString() == d.get(k).toString() })
    }
    if (failed > 0) kotlin.system.exitProcess(1)
}
