package com.arkly.next.store

import org.json.JSONArray
import org.json.JSONObject

/** Currency per account and entry (src/js/currency.js, Decisions 723, 768, 774). Pure, no Android types. Amounts are never converted. */
object CurrencyKit {
    const val DEFAULT_SYMBOL = "₹"
    val SYMBOLS = listOf("₹", "$", "€", "£", "¥", "₩", "₽", "₺", "₪", "₫", "฿", "₱", "₦", "R$", "Rs")

    /** One currency's entries, with the account facts (details, limit) every group needs. */
    class Group(val symbol: String, val items: List<JSONObject>)

    private fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)
    private fun JSONObject.num(k: String) = if (isNull(k)) 0L else optLong(k)
    private fun str(v: Any?) = if (v is String) v.trim() else ""
    private fun curOf(d: JSONObject) = str(d.opt("cur"))
    private fun shared(d: JSONObject) = d.text("kind") in listOf("details", "limit")
    private fun keyOf(name: String?) = BalanceKit.key(name)

    /** A symbol of up to five characters without control characters, else the default (money.js cleanSymbol). */
    fun cleanSymbol(text: String?): String {
        val s = str(text)
        return if (s.isNotEmpty() && s.length <= 5 && s.none { it.code < 0x20 }) s else DEFAULT_SYMBOL
    }

    /** An account's currency is `cur` of its latest `details` entry that has one. */
    fun accountCurrencies(items: List<JSONObject>): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        items.withIndex().filter { it.value.text("kind") == "details" && curOf(it.value).isNotEmpty() }
            .sortedWith(compareBy({ it.value.num("at") }, { it.index }))
            .forEach { out[keyOf(it.value.text("account"))] = cleanSymbol(curOf(it.value)) }
        return out
    }

    /** An entry's currency: its own `cur`, else its account's, else the default. */
    fun currencyOf(d: JSONObject, accounts: Map<String, String>, fallback: String, account: String = d.text("account")): String {
        val c = curOf(d)
        return if (c.isNotEmpty()) cleanSymbol(c) else accounts[keyOf(account)] ?: cleanSymbol(fallback)
    }

    /** The currency an account's amounts are in. */
    fun symbolOf(items: List<JSONObject>, account: String, fallback: String = DEFAULT_SYMBOL): String = accountCurrencies(items)[keyOf(account)] ?: cleanSymbol(fallback)

    private fun parts(d: JSONObject): List<JSONObject> = d.optJSONArray("splits")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } } ?: emptyList()
    private fun linked(d: JSONObject): List<String> = listOf(d.text("account"), d.text("counter")) + parts(d).map { it.text("account") }

    /** The accounts a group lists: those of its currency, and any its entries link to. */
    fun accountsIn(group: Group, accounts: List<BalanceKit.Account>, all: List<JSONObject>, fallback: String): List<BalanceKit.Account> {
        val own = accountCurrencies(all)
        val used = group.items.filter { !shared(it) }.flatMap { linked(it) }.map { keyOf(it) }.toSet()
        return accounts.filter { it.key in used || (own[it.key] ?: cleanSymbol(fallback)) == group.symbol }
    }

    /** One account's book: the group of its own currency, else the first that links to it. */
    fun bookOf(items: List<JSONObject>, key: String, fallback: String): Group {
        val groups = splitByCurrency(items, fallback)
        val own = accountCurrencies(items)[key] ?: cleanSymbol(fallback)
        val links = { g: Group -> g.items.any { !shared(it) && linked(it).any { n -> keyOf(n) == key } } }
        return groups.firstOrNull { it.symbol == own && links(it) } ?: groups.firstOrNull(links)
            ?: Group(own, groups.firstOrNull { it.symbol == own }?.items ?: items.filter { shared(it) })
    }

    /** One list per currency, the default first, then by first appearance; each goes to the balance rules unchanged, so nothing is added across currencies.
     *  A split payment whose parts fall in different currencies is divided, each copy holding its parts and their sum. */
    fun splitByCurrency(items: List<JSONObject>, fallback: String): List<Group> {
        val accounts = accountCurrencies(items)
        val groups = LinkedHashMap<String, MutableList<JSONObject>>()
        groups[cleanSymbol(fallback)] = mutableListOf()
        fun put(sym: String, d: JSONObject) { groups.getOrPut(sym) { mutableListOf() }.add(d) }
        for (d in items) {
            if (shared(d)) continue
            val ps = parts(d)
            if (ps.isEmpty()) { put(currencyOf(d, accounts, fallback), d); continue }
            val by = LinkedHashMap<String, MutableList<JSONObject>>()
            for (p in ps) by.getOrPut(currencyOf(d, accounts, fallback, p.text("account").ifEmpty { d.text("account") })) { mutableListOf() }.add(p)
            for ((sym, list) in by) put(sym, if (by.size == 1) d else JSONObject(d.toString()).put("splits", JSONArray(list)).put("amount", list.sumOf { it.num("amount") }))
        }
        val facts = items.filter { shared(it) }
        val out = groups.filter { it.value.isNotEmpty() }.map { Group(it.key, it.value + facts) }
        return out.ifEmpty { listOf(Group(cleanSymbol(fallback), facts)) }
    }

    /** An account moves to another currency (currency.js relabel, Decision 775): the new form of one of its entries, or null to leave it.
     *  keep: an entry with no currency of its own is stamped with the old one. Else one in the old currency moves to the new one, unconverted. */
    fun relabel(d: JSONObject, key: String, from: String, to: String, keep: Boolean, fallback: String): JSONObject? {
        if (d.text("kind") == "details") return null
        val ps = parts(d)
        val names = if (ps.isNotEmpty()) ps.map { it.text("account").ifEmpty { d.text("account") } } else listOf(d.text("account"), d.text("counter"))
        if (names.none { keyOf(it) == key }) return null
        if (ps.isNotEmpty() && !names.all { keyOf(it) == key }) return null // parts in other accounts keep following theirs
        val own = d.text("cur")
        if (keep) return if (own.isNotEmpty()) null else JSONObject(d.toString()).put("cur", from)
        if (own != from) return null // no own currency follows the account; a third currency stays
        val out = JSONObject(d.toString())
        if (to == cleanSymbol(fallback)) out.remove("cur") else out.put("cur", to)
        return out
    }

    /** What a money form stores (src/js/moneyui.js, Decision 773): the symbol, unless it is both the default and the account's. */
    fun formCurrency(chosen: String, accountOwn: String, fallback: String): String? =
        cleanSymbol(chosen).takeIf { it != cleanSymbol(fallback) || it != accountOwn }

    /** A money row's title with the symbol on its amount (Decision 876), or null when the title does not show the amount. */
    fun rowTitle(label: String, amount: String, symbol: String): String? =
        Regex("(?<![\\d.,])" + Regex.escape(amount) + "(?!\\d)").find(label)?.let { label.replaceRange(it.range, withSymbol(amount, symbol)) }

    /** An amount text with its symbol: after a minus sign, and with a space after a symbol made of letters (money.js formatAmount). */
    fun withSymbol(text: String, symbol: String): String {
        val sign = if (text.startsWith("−") || text.startsWith("-")) text.take(1) else ""
        return sign + symbol + (if (symbol.last() in 'A'..'Z' || symbol.last() in 'a'..'z') " " else "") + text.removePrefix(sign)
    }
}
