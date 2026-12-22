// Lays out every statement case and checks the pages: StatementDoc.kt. With a second argument, draws one of them to PNG files there.
import com.arkly.next.store.*
import java.awt.Color
import java.awt.Font
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO
import org.json.JSONArray

fun main(args: Array<String>) {
    val g = BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB).createGraphics()
    fun font(size: Float, bold: Boolean) = Font("SansSerif", if (bold) Font.BOLD else Font.PLAIN, 1).deriveFont(size)
    fun measure(s: String, size: Float, bold: Boolean) = font(size, bold).getStringBounds(s, java.awt.font.FontRenderContext(null, true, true)).width.toFloat()
    val cases = JSONArray(File(args[0]).readText())
    var failed = 0; var pageCount = 0; var most = -1; var shown: List<List<StatementDoc.Op>> = emptyList()
    val say = StatementDoc.Words2({ "%te %<tb %<tY".format(it) }, { "%te %<tb %<tY, %<tH:%<tM".format(it) }, { y, m -> "${m + 1}/$y" })
    for (i in 0 until cases.length()) {
        val c = cases.getJSONObject(i)
        val items = c.getJSONArray("items").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        if (i % 9 == 0) items.forEach { it.put("_note", "A long note ".repeat(if (i == 0) 900 else 8) + "x".repeat(300)) }
        val s = StatementKit.build(items, if (c.getBoolean("days")) StatementKit.between(c.getLong("from"), c.getLong("to")) else if (c.getBoolean("all")) null else StatementKit.range(c.getInt("y"), c.getInt("m").takeIf { it >= 0 }, c.getInt("sm")), c.getLong("now"))
        val pages = StatementDoc.layout(listOf(StatementDoc.Part(s, "Case $i") { "₹" + MoneyKit.formatPlain(it) }), say, c.getLong("now"), ::measure)
        pageCount += pages.size
        val off = pages.flatten().any { op -> when (op) {
            is StatementDoc.Words -> op.y > StatementDoc.HEIGHT - 10 || op.y < 10 || op.x < 0 || op.x + measure(op.text, op.size, op.bold) > StatementDoc.WIDTH
            is StatementDoc.Box -> op.y + op.h > StatementDoc.HEIGHT || op.x + op.w > StatementDoc.WIDTH
        } }
        // Body words and boxes stay above the footer.
        val low = pages.any { p -> p.dropLast(3).any { it is StatementDoc.Words && it.y > StatementDoc.HEIGHT - 42 } }
        val words = pages.flatten().filterIsInstance<StatementDoc.Words>()
        val ok = StatementDoc.tally(s) && words.any { it.text.startsWith("Tally checked") }
        if (off || low || !ok) { if (failed == 0) println("FAIL case $i off=$off low=$low tally=$ok"); failed++ }
        if (i != 0 && i % 9 != 0 && s.repayments.isNotEmpty() && s.accounts.size + s.entries.size > most) { most = s.accounts.size + s.entries.size; shown = pages }
    }
    if (args.size > 1) shown.forEachIndexed { n, ops ->
        val img = BufferedImage(StatementDoc.WIDTH * 2, StatementDoc.HEIGHT * 2, BufferedImage.TYPE_INT_RGB)
        val d = img.createGraphics()
        d.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON)
        d.color = Color.WHITE; d.fillRect(0, 0, img.width, img.height); d.scale(2.0, 2.0)
        for (op in ops) when (op) {
            is StatementDoc.Box -> { d.color = Color(op.color, true); d.fill(java.awt.geom.Rectangle2D.Float(op.x, op.y, op.w, op.h)) }
            is StatementDoc.Words -> { d.color = Color(op.color, true); d.font = font(op.size, op.bold); d.drawString(op.text, op.x, op.y) }
        }
        ImageIO.write(img, "png", File(args[1], "page${n + 1}.png"))
    }
    println(if (failed == 0) "all ${cases.length()} statements laid out on $pageCount pages" else "$failed failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
