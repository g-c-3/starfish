// Compares MoneyKit.openingDetails with the current app's money.js for every account type, lender, total and purpose (Decision 861). Argument: the file opening-fixtures.mjs wrote.
import com.arkly.next.store.MoneyKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    val x = JSONObject(File(args[0]).readText()).getJSONArray("cases")
    val keys = { o: JSONObject -> o.keys().asSequence().map { it as String }.toSet() }
    for (i in 0 until x.length()) {
        val c = x.getJSONObject(i)
        val total = if (c.isNull("total")) null else c.getLong("total")
        val got = MoneyKit.openingDetails(c.getString("account"), c.getString("type"), c.getLong("amount"), c.getLong("at"), c.getString("party"), total, c.getString("purpose"))
        val want = c.getJSONObject("json")
        if (!(keys(want) == keys(got) && keys(want).all { k -> want.get(k).toString() == got.get(k).toString() })) { println("FAIL #$i: want $want got $got"); failed++ }
    }
    println(if (failed == 0) "all ${x.length()} openings passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
