// Compares link support in MoneyKit with the current app's money.js and moneyui.js (Decision 857). Argument: the file link-fixtures.mjs wrote.
import com.arkly.next.store.MoneyKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    fun check(name: String, ok: Boolean) { println("${if (ok) "ok  " else "FAIL"} $name"); if (!ok) failed++ }
    val x = JSONObject(File(args[0]).readText())
    val table = x.getJSONObject("links")
    val types = x.getJSONArray("types")
    var n = 0
    for (kind in listOf("spent", "received")) {
        val byLink = table.getJSONObject(kind)
        check("same link names $kind", MoneyKit.LINKS.getValue(kind).map { it.first }.toSet() == byLink.keys().asSequence().map { it as String }.toSet())
        for (link in byLink.keys().asSequence().map { it as String }) {
            val fits = byLink.getJSONArray(link)
            for (t in 0 until types.length()) {
                val type = types.getString(t)
                val want = (0 until fits.length()).any { fits.getString(it) == type }
                val got = MoneyKit.linkedParts(kind, link, "Main", "Other", mapOf("Other" to type, "Main" to "bank"))
                n++
                if (want != (got != null) || (got != null && got != Triple(if (kind == "spent") "deposit" else "withdrawal", "Other", "Main"))) check("$kind $link on $type", false)
            }
        }
    }
    check("every link and account type agrees ($n)", failed == 0)
    val types1 = mapOf("O" to "bank")
    check("unknown link refused", MoneyKit.linkedParts("spent", "Gift", "Main", "O", types1) == null)
    check("same account refused", MoneyKit.linkedParts("spent", "Deposit", " main ", "MAIN", mapOf("MAIN" to "bank")) == null)
    check("no main account refused", MoneyKit.linkedParts("spent", "Deposit", "", "O", types1) == null)
    check("no linked account refused", MoneyKit.linkedParts("spent", "Deposit", "Main", "", types1) == null)
    check("unknown account refused", MoneyKit.linkedParts("spent", "Deposit", "Main", "Nowhere", types1) == null)
    val cases = x.getJSONArray("cases")
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val inp = c.getJSONObject("input")
        val kind = inp.getString("kind"); val link = inp.optString("link")
        val d = MoneyKit.details(kind, inp.getLong("amount"), inp.getString("category"), inp.getString("method"), inp.optString("person"), inp.getLong("at"), null,
            inp.optString("account"), null, "", inp.optString("counter"), null, true, link)
        val want = c.getJSONObject("json")
        val keys = { o: JSONObject -> o.keys().asSequence().map { it as String }.toSet() }
        check("json #$i $kind '$link'", keys(want) == keys(d) && keys(want).all { k -> want.get(k).toString() == d.get(k).toString() })
        check("summary #$i", MoneyKit.summary(kind, inp.getLong("amount"), inp.optString("person").trim(), inp.getString("category").trim(), "", if (d.has("link")) link else "") == c.getString("summary"))
    }
    // An edit keeps a link while the entry is still a Deposit or Withdrawal with its other side, and drops it otherwise (money.js normalize).
    val old = MoneyKit.details("deposit", 5000, "", "", "", 1000, null, "HDFC", null, "", "Visa", null, true, "Bill Payment")
    val kept = MoneyKit.edit(old, "deposit", 6000, "", "", "", null, "HDFC", null, "", "Visa", null, true, "Bill Payment")
    check("edit keeps the link", kept.optString("link") == "Bill Payment" && kept.getLong("amount") == 6000L)
    check("edit to Spent drops it", !MoneyKit.edit(old, "spent", 5000, "", "", "", null, "HDFC", null, "", "Visa", null, true, "Bill Payment").has("link"))
    check("edit without its other side drops it", !MoneyKit.edit(old, "deposit", 5000, "", "", "", null, "HDFC", null, "", "", null, true, "Bill Payment").has("link"))
    check("editDone keeps the link", MoneyKit.editDone(old, "deposit", 5000, "", "", "", "HDFC", "", "Visa", "Bill Payment").optString("link") == "Bill Payment")
    if (failed > 0) kotlin.system.exitProcess(1)
}
