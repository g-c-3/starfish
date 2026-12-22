package com.arkly.next

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.net.Uri
import androidx.core.content.FileProvider
import com.arkly.next.store.StatementDoc
import java.io.File
import java.io.OutputStream
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.GregorianCalendar
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

// Draws StatementDoc's pages with Android's own PDF writer (Decision 889). Nothing leaves the phone unless Share or Save is tapped.
object StatementPdf {
    suspend fun save(context: Context, target: Uri, parts: List<StatementDoc.Part>): Unit = withContext(Dispatchers.IO) {
        val out = context.contentResolver.openOutputStream(target, "wt") ?: error("the file could not be opened")
        out.use { write(parts, it) }
    }

    /** One copy at a time is kept in the cache, so the app that receives it can read it. */
    suspend fun share(context: Context, parts: List<StatementDoc.Part>, name: String) {
        val file = withContext(Dispatchers.IO) {
            val dir = File(context.cacheDir, "statement")
            dir.deleteRecursively()
            dir.mkdirs()
            File(dir, name.replace(Regex("[\\\\/:*?\"<>|]"), "-")).also { f -> f.outputStream().use { write(parts, it) } }
        }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
        val send = Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(name, uri)
        context.startActivity(Intent.createChooser(send, "Share statement"))
    }

    private fun write(parts: List<StatementDoc.Part>, out: OutputStream) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
        fun style(size: Float, bold: Boolean) {
            paint.textSize = size
            paint.typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        }
        val date = DateFormat.getDateInstance(DateFormat.MEDIUM)
        val time = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT)
        val month = SimpleDateFormat("MMM yyyy", Locale.getDefault())
        val say = StatementDoc.Words2({ date.format(Date(it)) }, { time.format(Date(it)) }, { y, m -> month.format(GregorianCalendar(y, m, 1).time) })
        val pages = StatementDoc.layout(parts, say, System.currentTimeMillis()) { s, size, bold -> style(size, bold); paint.measureText(s) }
        val pdf = PdfDocument()
        try {
            pages.forEachIndexed { i, ops ->
                val page = pdf.startPage(PdfDocument.PageInfo.Builder(StatementDoc.WIDTH, StatementDoc.HEIGHT, i + 1).create())
                for (op in ops) when (op) {
                    is StatementDoc.Box -> { paint.color = op.color; page.canvas.drawRect(op.x, op.y, op.x + op.w, op.y + op.h, paint) }
                    is StatementDoc.Words -> { style(op.size, op.bold); paint.color = op.color; page.canvas.drawText(op.text, op.x, op.y, paint) }
                }
                pdf.finishPage(page)
            }
            pdf.writeTo(out)
        } finally {
            pdf.close()
        }
    }
}
