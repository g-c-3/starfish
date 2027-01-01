// Runs ArklyFileCore.kt on a desktop for kotlin-engine-check.mjs. "-" = no key.
package t
import java.io.File

private fun key(hex: String) = if (hex == "-") null else ByteArray(hex.length / 2) { hex.substring(2 * it, 2 * it + 2).toInt(16).toByte() }

fun main(a: Array<String>) {
    try {
        when (a[0]) {
            "write" -> { // level key chunk in out piece
                val w = ArklyFileWriter(File(a[5]), a[1].toInt(), key(a[2]), a[3].toInt())
                val bytes = File(a[4]).readBytes()
                var at = 0
                while (at < bytes.size) { val n = minOf(a[6].toInt(), bytes.size - at); w.append(bytes.copyOfRange(at, at + n)); at += n }
                w.finish()
            }
            "read" -> File(a[3]).outputStream().use { out -> readArklyFile(File(a[2]), key(a[1]), { b, n -> out.write(b, 0, n) }, { }) }
            "rewrite" -> rewriteArklyFile(File(a[1]), key(a[2]), File(a[3]), a[4].toInt(), key(a[5]), a[6].toInt()) { }
        }
        print("ok")
    } catch (e: ArklySourceException) { print("source:${e.message}") } catch (e: Throwable) { print("write:${e.message}") }
}
