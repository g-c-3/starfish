package __PACKAGE__

import org.json.JSONObject
import java.io.File
import java.io.InputStream
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

// Reads a format 2 backup (src/js/backup.js) and writes nothing (Decision 996). No Android imports: the checks run it on a desktop.
// Line 1 is plain {version, salt, kdfIterations, hint}; every later line is {iv, c}, AES-256-GCM with the line number as
// additional data. Order: head, then per entry its record, body pieces and file chunks, then end.

class ArklyBackupReport(val entries: Int, val files: Int, val skipped: Int)

private class Lines(private val input: InputStream) {
    private val buffer = ByteArray(1 shl 16)
    private var at = 0
    private var size = 0
    var taken = 0L
        private set

    // The next line without its newline, or null at the end.
    fun next(): String? {
        val line = java.io.ByteArrayOutputStream()
        while (true) {
            if (at == size) {
                size = input.read(buffer)
                at = 0
                if (size < 0) { size = 0; return if (line.size() == 0) null else line.toString("UTF-8") }
            }
            var end = at
            while (end < size && buffer[end] != '\n'.code.toByte()) end++
            line.write(buffer, at, end - at)
            taken += end - at
            if (end < size) { at = end + 1; taken++; return line.toString("UTF-8") }
            at = end
        }
    }
}

// onProgress: 0..1 by bytes of the file read.
fun checkArklyBackup(file: File, passkey: CharArray, decode: (String) -> ByteArray, onProgress: (Double) -> Unit): ArklyBackupReport {
    val total = maxOf(1L, file.length())
    file.inputStream().use { input ->
        val lines = Lines(input)
        val header = JSONObject(checkNotNull(lines.next()) { "the file is empty" })
        check(header.getInt("version") == 2) { "not a format 2 backup" }
        val spec = PBEKeySpec(passkey, decode(header.getString("salt")), header.getInt("kdfIterations"), 256)
        val key = SecretKeySpec(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded, "AES")
        spec.clearPassword()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        var n = 0

        fun take(): ByteArray {
            val line = JSONObject(checkNotNull(lines.next()) { "the backup ends early" })
            n++
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, decode(line.getString("iv"))))
            cipher.updateAAD(n.toString().toByteArray())
            val plain = cipher.doFinal(decode(line.getString("c")))
            onProgress(minOf(1.0, lines.taken.toDouble() / total))
            return plain
        }
        fun record() = JSONObject(String(take(), Charsets.UTF_8))

        check(record().getString("t") == "head") { "the first record is not the head" }
        var entries = 0
        var files = 0
        while (true) {
            val rec = record()
            if (rec.getString("t") == "end") {
                check(rec.getInt("entries") == entries && rec.getInt("files") == files) { "the counts do not match" }
                check(lines.next() == null) { "more lines after the end" }
                return ArklyBackupReport(entries, files, rec.getInt("skippedFiles"))
            }
            check(rec.getString("t") == "entry") { "an unknown record" }
            check(rec.getJSONObject("entry").getString("id").isNotEmpty()) { "an entry without an id" }
            repeat(rec.getInt("nBody") + rec.getInt("nFile")) { take() }
            entries++
            if (rec.getBoolean("hasFile")) files++
        }
    }
}
