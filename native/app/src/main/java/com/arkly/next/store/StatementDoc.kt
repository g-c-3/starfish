package com.arkly.next.store

import org.json.JSONObject

// The Statement laid out on A4 pages as drawing steps (src/js/statementpdf.js, Decision 889), pure JVM. StatementPdf.kt draws them.
object StatementDoc {
    const val WIDTH = 595
    const val HEIGHT = 842
    private const val M = 36f
    private const val CW = WIDTH - 2 * M
    private const val BOTTOM = HEIGHT - 50f

    sealed class Op
    class Words(val x: Float, val y: Float, val text: String, val size: Float, val bold: Boolean, val color: Int) : Op() // y: baseline, from the top
    class Box(val x: Float, val y: Float, val w: Float, val h: Float, val color: Int) : Op()

    /** One currency's statement; [amount] writes a figure with its symbol, never signed. */
    class Part(val model: StatementKit.Model, val label: String, val amount: (Long) -> String)
    class Words2(val date: (Long) -> String, val dateTime: (Long) -> String, val month: (Int, Int) -> String)

    private const val INK = 0xFF1F2937.toInt()
    private const val MUTED = 0xFF6B7280.toInt()
    private const val RULE = 0xFFD1D5DB.toInt()
    private const val FILL = 0xFFF3F4F6.toInt()
    private const val WHITE = -1
    private const val BRAND = 0xFF2E7D6F.toInt()
    private const val IN = 0xFF15803D.toInt()
    private const val OUT = 0xFFB91C1C.toInt()
    private const val BANK = 0xFF0F766E.toInt()
    private const val UPCOMING = 0xFFBE185D.toInt()
    private const val CREDIT = 0xFF8E4A9E.toInt()

    private class Col(val label: String, val w: Float, val right: Boolean = false)
    private class Row(val cells: List<List<String>>, val style: Int = 0) // 1: muted, 2: total

    private fun row(vararg cells: String) = Row(cells.map { listOf(it) })
    private fun total(vararg cells: String) = Row(cells.map { listOf(it) }, 2)
    private fun tint(c: Int): Int {
        fun part(shift: Int) = Math.round(((c shr shift) and 255) * 0.12 + 255 * 0.88).toInt() shl shift
        return (0xFF shl 24) or part(16) or part(8) or part(0)
    }
    private fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)

    /** The check printed last: the listed entries add up to the summary (statement.js tallyCheck). */
    fun tally(s: StatementKit.Model): Boolean {
        fun sum(kind: String) = s.entries.filter { it.text("kind") == kind }.sumOf { it.optLong("amount") }
        return sum("received") == s.received && sum("spent") == s.spent && sum("deposit") == s.deposits && sum("withdrawal") == s.withdrawals &&
            sum("toreceive") == s.toReceive.total && sum("topay") == s.toPay.total &&
            s.accounts.all { a -> a.open + a.moneyIn - a.moneyOut == a.close && a.lines.withIndex().all { (i, l) -> l.balance == (if (i == 0) a.open else a.lines[i - 1].balance) + l.delta } }
    }

    private class Sheet(val label: String, val measure: (String, Float, Boolean) -> Float) {
        val pages = mutableListOf<MutableList<Op>>()
        var y = 0f
        private val ops get() = pages.last()
        fun width(s: String, size: Float, bold: Boolean = false) = measure(s, size, bold)
        fun box(x: Float, top: Float, w: Float, h: Float, color: Int) { ops.add(Box(x, top, w, h, color)) }
        /** [w] > 0 with [right]: the words end at x + w. */
        fun words(s: String, x: Float, base: Float, size: Float = 8.5f, bold: Boolean = false, color: Int = INK, w: Float = 0f, right: Boolean = false) {
            ops.add(Words(if (right) x + w - width(s, size, bold) else x, base, s, size, bold, color))
        }
        fun newPage() {
            pages.add(mutableListOf())
            box(0f, 0f, WIDTH.toFloat(), 40f, BRAND)
            words("Arkly · Money statement", M, 26f, 11f, true, WHITE)
            words(label, M, 26f, 9.5f, true, WHITE, CW, true)
            y = 64f
        }
        fun need(h: Float) { if (y + h > BOTTOM) newPage() }
        fun heading(text: String, color: Int) {
            need(120f); y += 6f // never alone at the foot of a page
            box(M, y - 12f, 4f, 16f, color); words(text, M + 10, y, 12f, true, color)
            y += 14f
        }
        fun note(text: String) { wrap(text, CW, 7.3f, false).forEach { need(10f); words(it, M, y, 7.3f, false, MUTED); y += 10f }; y += 6f }

        fun wrap(text: String, w: Float, size: Float, bold: Boolean): List<String> {
            val out = mutableListOf<String>()
            for (para in text.split(Regex("\\r?\\n"))) {
                var line = ""
                for (word in para.replace('\t', ' ').split(' ')) {
                    var rest = word
                    while (width(rest, size, bold) > w && rest.length > 1) { // a word wider than its cell is cut
                        var k = rest.length - 1
                        while (k > 1 && width(rest.substring(0, k), size, bold) > w) k--
                        if (rest[k - 1].isHighSurrogate() && k > 1) k--
                        if (line.isNotEmpty()) { out.add(line); line = "" }
                        out.add(rest.substring(0, k)); rest = rest.substring(k)
                    }
                    val next = if (line.isEmpty()) rest else "$line $rest"
                    if (width(next, size, bold) <= w) line = next else { if (line.isNotEmpty()) out.add(line); line = rest }
                }
                out.add(line)
            }
            return out
        }

        /** The head repeats on a new page; a row never breaks, except one taller than a page. */
        fun table(cols: List<Col>, rows: List<Row>, color: Int) {
            val size = 7.8f; val lh = 10f; val pad = 4f
            fun head() {
                box(M, y, CW, 18f, color)
                var x = M
                for (c in cols) { words(c.label, x + pad, y + 12f, size, true, WHITE, c.w - 2 * pad, c.right); x += c.w }
                y += 18f
            }
            need(62f); head()
            var zebra = false
            for (r in rows) {
                val all = r.cells.mapIndexed { i, cell -> cell.flatMap { wrap(it, cols[i].w - 2 * pad, size, r.style == 2) } }
                val count = all.maxOf { it.size }
                var from = 0
                while (from < count) {
                    val n = minOf(count - from, 60)
                    val h = n * lh + 2 * pad - 2
                    if (y + h > BOTTOM) { newPage(); head() }
                    if (r.style == 2) box(M, y, CW, h, tint(color)) else if (r.style == 0 && zebra) box(M, y, CW, h, FILL)
                    var x = M
                    all.forEachIndexed { i, lines ->
                        lines.drop(from).take(n).forEachIndexed { k, s -> words(s, x + pad, y + pad + 6 + k * lh, size, r.style == 2, if (r.style == 1) MUTED else INK, cols[i].w - 2 * pad, cols[i].right) }
                        x += cols[i].w
                    }
                    y += h; box(M, y, CW, 0.5f, RULE)
                    from += n
                }
                if (r.style == 0) zebra = !zebra
            }
            y += 18f
        }
    }

    private val TYPES = mapOf("cash" to "Cash", "bank" to "Bank account", "credit" to "Credit card", "prepaid" to "Prepaid card", "loan" to "Loan", "finance" to "Money lent")
    private val BOOKS = listOf("cash" to "Cash in hand", "bank" to "Bank accounts", "prepaid" to "Prepaid cards", "loan" to "Loans", "finance" to "Money lent", "credit" to "Credit cards")

    /** Every page of every part; each part numbers its own pages. */
    fun layout(parts: List<Part>, say: Words2, now: Long, measure: (String, Float, Boolean) -> Float): List<List<Op>> = parts.flatMap { one(it, say, now, measure) }

    private fun one(part: Part, say: Words2, now: Long, measure: (String, Float, Boolean) -> Float): List<List<Op>> {
        val s = part.model
        val sheet = Sheet(part.label, measure)
        fun amt(n: Long) = part.amount(n)
        fun signed(n: Long) = (if (n < 0) "−" else "") + amt(Math.abs(n))
        fun blank(n: Long) = if (n == 0L) "-" else amt(n)
        val of = { kind: String -> s.entries.filter { it.text("kind") == kind } }
        sheet.newPage()
        sheet.words("Money statement", M, sheet.y + 6, 20f, true, BRAND); sheet.y += 28f
        sheet.words(part.label, M, sheet.y, 11.5f, true); sheet.y += 14f
        sheet.box(M, sheet.y, CW, 40f, FILL)
        listOf("Period" to "${say.date(s.range.first)} - ${say.date(s.range.last)}", "Generated" to say.dateTime(now), "Entries" to "${s.entries.size}").forEachIndexed { i, (k, v) ->
            val x = M + 10 + i * (CW / 3)
            sheet.words(k, x, sheet.y + 15, 7.5f, false, MUTED); sheet.words(v, x, sheet.y + 30, 9.5f, true)
        }
        sheet.y += 56f

        sheet.heading("Summary", BRAND)
        val sections = listOf(Triple("Payment", "received" to s.received, "spent" to s.spent), Triple("Bank", "deposit" to s.deposits, "withdrawal" to s.withdrawals),
            Triple("Upcoming", "toreceive" to s.toReceive.total, "topay" to s.toPay.total))
        sheet.table(listOf(Col("Section", 150f), Col("Entries", 55f, true), Col("In", 106f, true), Col("Out", 106f, true), Col("Net", 106f, true)),
            sections.map { (name, i, o) -> row(name, "${of(i.first).size + of(o.first).size}", amt(i.second), amt(o.second), signed(i.second - o.second)) }, BRAND)
        sheet.note("In and Out are what each section received and gave. Upcoming is expected, not yet paid.")

        if (s.accounts.isNotEmpty()) {
            sheet.heading("Accounts", BRAND)
            sheet.table(listOf(Col("Account", 140f), Col("Type", 82f), Col("Opening", 76f, true), Col("In", 76f, true), Col("Out", 76f, true), Col("Closing", 73f, true)),
                s.accounts.map { row(it.label, TYPES[it.type] ?: it.type, signed(it.open), amt(it.moneyIn), amt(it.moneyOut), signed(it.close)) }, BRAND)
            sheet.note("Opening is the balance at the start of the period; a credit card shows what is owed.")
            if (s.unassigned > 0) sheet.note(if (s.unassigned == 1) "1 movement is not counted toward an account." else "${s.unassigned} movements are not counted toward an account.")
        }

        fun ranked(title: String, list: List<Pair<String, Long>>, color: Int) {
            if (list.isEmpty()) return
            val rows = list.take(6).map { row(it.first, amt(it.second)) }.toMutableList()
            if (list.size > 6) rows.add(row("${list.size - 6} others", amt(list.drop(6).sumOf { it.second })))
            sheet.table(listOf(Col(title, 373f), Col("Amount", 150f, true)), rows, color)
        }
        ranked("Spent by method", s.spentBy, BRAND); ranked("Received by method", s.receivedBy, BRAND); ranked("By tag", s.tags, BRAND)
        fun via(list: List<Pair<String, Long>>) = list.map { (k, v) -> (MoneyKit.VIA.firstOrNull { it.first == k }?.second ?: k) to v }
        ranked("Deposits via", via(s.depositsVia), BANK); ranked("Withdrawals via", via(s.withdrawalsVia), BANK)
        if (s.toPay.total != 0L || s.toReceive.total != 0L) sheet.table(listOf(Col("Upcoming", 163f), Col("Total", 90f, true), Col("Open", 90f, true), Col("Overdue", 90f, true), Col("Done", 90f, true)),
            listOf("To pay" to s.toPay, "To receive" to s.toReceive).map { (n, d) -> row(n, amt(d.total), amt(d.open), amt(d.overdue), amt(d.done)) }, UPCOMING)

        if (s.months.isNotEmpty()) {
            sheet.heading("Month by month", BRAND)
            val heads = listOf("Spent", "Received", "Deposited", "Withdrawn", "To pay", "To receive")
            val rows = s.months.map { m -> row(say.month(m.y, m.m), blank(m.spent), blank(m.received), blank(m.deposit), blank(m.withdrawal), blank(m.toPay), blank(m.toReceive), "${m.count}") }.toMutableList()
            rows.add(total("Total", amt(s.spent), amt(s.received), amt(s.deposits), amt(s.withdrawals), amt(s.toPay.total), amt(s.toReceive.total), "${s.entries.size}"))
            sheet.table(listOf(Col("Month", 69f)) + heads.map { Col(it, 69f, true) } + Col("Entries", 40f, true), rows, BRAND)
        }

        // One list per section: Date, Type, Details, then how it was paid, out and in.
        fun list(title: String, color: Int, inKind: String, outKind: String, fourth: String, outHead: String, inHead: String) {
            val mine = s.entries.filter { it.text("kind") == inKind || it.text("kind") == outKind }
            if (mine.isEmpty()) return
            sheet.heading("$title - entries", color)
            val upcoming = inKind == "toreceive"
            val rows = mine.map { d ->
                val kind = d.text("kind")
                val detail = mutableListOf<String>()
                if (d.text("person").isNotEmpty()) detail.add("${when (kind) { "topay" -> "To"; "toreceive" -> "From"; else -> "Name" }}: ${d.text("person")}")
                val tags = d.text("category").split(',').map { it.trim() }.filter { it.isNotEmpty() }
                if (tags.isNotEmpty()) detail.add("Tags: ${tags.joinToString(", ")}")
                val split = d.optJSONArray("splits")
                val paid = if (split != null && split.length() > 0) (0 until split.length()).map { split.getJSONObject(it) } else listOf(d)
                val methods = paid.map { p -> val name = p.text("method").ifEmpty { "Not stated" }; if (paid.size > 1) "$name  ${amt(p.optLong("amount"))}" else name }
                if (kind != "spent" && kind != "received") detail.add("Method: ${methods.joinToString(" + ")}")
                if (d.text("_note").isNotEmpty()) detail.add("Notes: ${d.text("_note")}")
                val how = when {
                    upcoming -> listOfNotNull(MoneyKit.status(d, now)?.replaceFirstChar { it.uppercase() }, d.optLong("doneAt").takeIf { it != 0L && !d.isNull("doneAt") }?.let { "Done on: ${say.date(it)}" }, "Entered: ${say.date(d.optLong("at"))}")
                    MoneyKit.isBank(kind) -> listOf(d.text("via").let { v -> MoneyKit.VIA.firstOrNull { it.first == v }?.second ?: "-" })
                    else -> methods
                }
                Row(listOf(listOf(say.date(StatementKit.timeOf(d))), listOf(MoneyKit.ALL.firstOrNull { it.first == kind }?.second ?: kind), detail, how,
                    listOf(if (kind == outKind) amt(d.optLong("amount")) else ""), listOf(if (kind == inKind) amt(d.optLong("amount")) else "")))
            }.toMutableList()
            fun sum(kind: String) = mine.filter { it.text("kind") == kind }.sumOf { it.optLong("amount") }
            rows.add(total("Total", "${mine.size}", "", "", amt(sum(outKind)), amt(sum(inKind))))
            sheet.table(listOf(Col("Date", 58f), Col("Type", 62f), Col("Details", 166f), Col(fourth, 90f), Col(outHead, 73f, true), Col(inHead, 74f, true)), rows, color)
        }
        list("Payment", BRAND, "received", "spent", "Method", "Spent", "Received")
        list("Bank", BANK, "deposit", "withdrawal", "Via", "Withdrawn", "Deposited")
        list("Upcoming", UPCOMING, "toreceive", "topay", "Status", "To pay", "To receive")

        if (s.repayments.isNotEmpty()) {
            sheet.heading("Repayments", CREDIT)
            val rows = s.repayments.map { row(say.dateTime(it.at), "${it.type}: ${it.from} → ${it.to}", amt(it.amount)) }.toMutableList()
            rows.add(total("Total", "", amt(s.repayments.sumOf { it.amount })))
            sheet.table(listOf(Col("Date and time", 100f), Col("Details", 343f), Col("Payments", 80f, true)), rows, CREDIT)
        }

        for ((type, title) in BOOKS) {
            val mine = s.accounts.filter { it.type == type }
            if (mine.isEmpty()) continue
            val color = if (type == "credit" || type == "loan") CREDIT else BANK
            val owed = BalanceKit.isOwed(type)
            sheet.heading("$title - account book", color)
            for (a in mine) {
                sheet.need(90f)
                sheet.box(M, sheet.y - 4, CW, 18f, tint(color))
                sheet.words(a.label, M + 8, sheet.y + 8, 10f, true, color)
                sheet.words("Opening ${signed(a.open)} → Closing ${signed(a.close)}", M, sheet.y + 8, 8.5f, true, INK, CW - 8, true)
                sheet.y += 18f
                val rows = mutableListOf(Row(listOf(say.date(s.range.first), "Balance at the start of the period", "", "", signed(a.open)).map { listOf(it) }, 1))
                for (l in a.lines) {
                    val (name, more) = LedgerKit.describe(l)
                    val was = l.entry?.takeIf { l.kind == "adjust" && it.has("from") && it.has("to") }?.let { "Balance was ${signed(it.optLong("from"))}, now ${signed(it.optLong("to"))}" }
                    rows.add(Row(listOf(listOf(say.dateTime(l.at)), listOf(name) + more + listOfNotNull(was),
                        listOf(if (l.delta > 0) amt(l.delta) else ""), listOf(if (l.delta < 0) amt(-l.delta) else ""), listOf(signed(l.balance)))))
                }
                rows.add(total("Total", if (a.count == 1) "1 movement" else "${a.count} movements", amt(a.moneyIn), amt(a.moneyOut), signed(a.close)))
                sheet.table(listOf(Col("Date and time", 100f), Col("Details", 176f), Col(if (owed) "Charges" else "In", 68f, true), Col(if (owed) "Payments" else "Out", 68f, true), Col(if (owed) "Owed" else "Balance", 111f, true)), rows, color)
            }
        }

        val ok = tally(s)
        sheet.need(44f)
        sheet.box(M, sheet.y, CW, 38f, tint(if (ok) IN else OUT))
        sheet.words(if (ok) "Tally checked: every entry listed is in the totals above." else "Tally mismatch: a listed entry is not in the totals.", M + 10, sheet.y + 16, 8.8f, true, if (ok) IN else OUT)
        sheet.words("${s.entries.size} entries in this period. Each section total on its list equals its row in the summary.", M + 10, sheet.y + 30, 7.6f, false, MUTED)

        sheet.pages.forEachIndexed { i, ops ->
            ops.add(Box(M, HEIGHT - 34f, CW, 0.5f, RULE))
            ops.add(Words(M, HEIGHT - 22f, "Arkly - Money statement - ${part.label}", 7.3f, false, MUTED))
            val of2 = "Page ${i + 1} of ${sheet.pages.size}"
            ops.add(Words(M + CW - measure(of2, 7.3f, false), HEIGHT - 22f, of2, 7.3f, false, MUTED))
        }
        return sheet.pages
    }
}
