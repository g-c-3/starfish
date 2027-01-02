// Runs ArklyBackupCore.kt on a desktop for backup-kotlin-check.mjs.
package t
import java.io.File

fun main(a: Array<String>) {
    try {
        var last = 0.0
        val r = checkArklyBackup(File(a[0]), a[1].toCharArray(), { java.util.Base64.getDecoder().decode(it) }) { check(it >= last) { "progress went back" }; last = it }
        print("ok ${r.entries} ${r.files} ${r.skipped} ${"%.2f".format(java.util.Locale.ROOT, last)}")
    } catch (e: Throwable) { print("no ${e.javaClass.simpleName}: ${e.message}") }
}
