// SharedCopy.kt on real files: what is deleted and what is left.
import com.arkly.next.store.SharedCopy
import java.io.File

fun main() {
    val dir = java.nio.file.Files.createTempDirectory("copy").toFile()
    val now = System.currentTimeMillis()
    val ages = mapOf("new.pdf" to 0L, "nine.pdf" to 9 * 60_000L, "eleven.pdf" to 11 * 60_000L, "day.pdf" to 86_400_000L, "ahead.pdf" to -3_600_000L, "soon.pdf" to -60_000L)
    ages.forEach { (n, age) -> File(dir, n).apply { writeText("x"); setLastModified(now - age) } }
    SharedCopy.dropOld(dir, now)
    SharedCopy.dropOld(File(dir, "missing"), now)
    val left = dir.list()!!.sorted()
    dir.deleteRecursively()
    check(left == listOf("new.pdf", "nine.pdf", "soon.pdf")) { "FAIL left $left" }
    println("shared copy check passed")
}
