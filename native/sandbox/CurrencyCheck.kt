// Compares CurrencyKit with the current app's currency.js and money.js (Decision 868). Argument: the file currency-fixtures.mjs wrote.
import com.arkly.next.store.BalanceKit
import com.arkly.next.store.CurrencyKit
import org.json.JSONObject
import java.io.File

fun main(args: Array<String>) {
    var failed = 0
    val x = JSONObject(File(args[0]).readText())
    val sig = { l: List<JSONObject> -> l.map { d -> val sp = d.optJSONArray("splits"); listOf(d.getString("id"), d.get("amount").toString(), (0 until (sp?.length() ?: 0)).joinToString("|") { "${sp!!.getJSONObject(it).getString("account")}:${sp.getJSONObject(it).get("amount")}" }).joinToString("~") } }
    val strs = { a: org.json.JSONArray -> (0 until a.length()).map { a.getString(it) } }
    val cs = x.getJSONArray("cases")
    for (i in 0 until cs.length()) {
        val c = cs.getJSONObject(i)
        val items = (0 until c.getJSONArray("items").length()).map { c.getJSONArray("items").getJSONObject(it) }
        val fb = c.getString("fallback")
        val wantCur = c.getJSONObject("accountCurrencies"); val gotCur = CurrencyKit.accountCurrencies(items)
        if (gotCur.size != wantCur.length() || gotCur.any { (k, v) -> wantCur.optString(k) != v }) { println("FAIL #$i accountCurrencies want $wantCur got $gotCur"); failed++ }
        val groups = CurrencyKit.splitByCurrency(items, fb); val wg = c.getJSONArray("groups")
        if (groups.size != wg.length()) { println("FAIL #$i group count ${groups.size} want ${wg.length()}"); failed++; continue }
        val accts = strs(c.getJSONArray("keys")).map { BalanceKit.Account(it, it, "bank") }
        for (g in groups.indices) {
            val w = wg.getJSONObject(g)
            if (groups[g].symbol != w.getString("symbol") || sig(groups[g].items) != strs(w.getJSONArray("items"))) { println("FAIL #$i group $g: want ${w.getString("symbol")} ${w.getJSONArray("items")} got ${groups[g].symbol} ${sig(groups[g].items)}"); failed++ }
            val got = CurrencyKit.accountsIn(groups[g], accts, items, fb).map { it.key }
            if (got != strs(w.getJSONArray("accounts"))) { println("FAIL #$i accountsIn $g: want ${w.getJSONArray("accounts")} got $got"); failed++ }
        }
        val wb = c.getJSONArray("books")
        for (b in 0 until wb.length()) {
            val w = wb.getJSONObject(b); val got = CurrencyKit.bookOf(items, w.getString("key"), fb)
            if (got.symbol != w.getString("symbol") || sig(got.items) != strs(w.getJSONArray("items"))) { println("FAIL #$i bookOf ${w.getString("key")}: want ${w.getString("symbol")} ${w.getJSONArray("items")} got ${got.symbol} ${sig(got.items)}"); failed++ }
        }
    }
    val ts = x.getJSONArray("texts")
    for (i in 0 until ts.length()) {
        val t = ts.getJSONObject(i); val minor = t.getLong("minor")
        val plain = (if (minor < 0) "−" else "") + com.arkly.next.store.MoneyKit.formatPlain(Math.abs(minor))
        val got = CurrencyKit.withSymbol(plain, t.getString("sym")).replace("−", "-")
        // The current app groups digits by the phone's separators (Indian for ₹ and Rs); the native labels group them fixed. Sign, symbol, spacing and digits are compared.
        val want = t.getString("text")
        if (got.replace(",", "") != want.replace(",", "")) { println("FAIL text #$i want $want got $got"); failed++ }
    }
    val bs = x.getJSONArray("built")
    val same = { want: JSONObject?, got: JSONObject -> want != null && want.keys().asSequence().toSet() == got.keys().asSequence().toSet() && want.keys().asSequence().all { k -> want.get(k as String).toString() == got.get(k).toString() } }
    for (i in 0 until bs.length()) {
        val b = bs.getJSONObject(i); val cur = b.getString("cur"); val acc = b.getString("account"); val at = b.getLong("at")
        val got = mapOf(
            "opening" to com.arkly.next.store.MoneyKit.openingDetails(acc, "bank", 12345, at, cur = cur),
            "limit" to com.arkly.next.store.MoneyKit.limitDetails(acc, 50000, null, null, at, cur),
            "details" to com.arkly.next.store.MoneyKit.accountDetails(acc, null, null, at, cur),
            "adjust" to com.arkly.next.store.MoneyKit.adjustDetails(acc, true, 500, "missed", "x", at, 100, 600, cur))
        for ((k, d) in got) if (!same(b.optJSONObject(k), d)) { println("FAIL built #$i $k: want ${b.opt(k)} got $d"); failed++ }
    }
    val ss = x.getJSONArray("syms")
    for (i in 0 until ss.length()) { val s = ss.getJSONObject(i); if (CurrencyKit.cleanSymbol(s.getString("in")) != s.getString("out")) { println("FAIL cleanSymbol ${s.getString("in")}"); failed++ } }
    val ms = x.getJSONArray("moves")
    var changed = 0
    val flat = { o: JSONObject -> o.keys().asSequence().map { it as String }.sorted().joinToString { "$it=${o.get(it)}" } }
    for (i in 0 until ms.length()) {
        val m = ms.getJSONObject(i)
        val got = CurrencyKit.relabel(m.getJSONObject("d"), m.getString("key"), m.getString("from"), m.getString("to"), m.getBoolean("keep"), m.getString("fallback"))?.let(flat)
        val want = m.optJSONObject("want")?.let(flat)
        if (want != null) changed++
        if (got != want) { println("FAIL move #$i want $want got $got"); failed++ }
    }
    println("moves: ${ms.length()}, of which $changed rewrite an entry")
    println(if (failed == 0) "all ${cs.length()} cases, ${ts.length()} texts, ${ss.length()} symbols and ${bs.length() * 4} entries passed" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
