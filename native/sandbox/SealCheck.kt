// Runs Seal on the JVM.
import com.arkly.next.store.Seal
import java.io.ByteArrayOutputStream

fun main() {
    var failed = 0
    fun check(name: String, ok: Boolean) { println("${if (ok) "ok  " else "FAIL"} $name"); if (!ok) failed++ }
    fun refused(name: String, work: () -> Unit) = check(name, runCatching(work).isFailure)
    val seal = Seal(ByteArray(32) { it.toByte() })
    val other = Seal(ByteArray(32))
    val record = seal.seal("Note ₹".toByteArray(), "a")
    check("record", String(seal.open(record, "a")) == "Note ₹")
    check("fresh iv", !record.contentEquals(seal.seal("Note ₹".toByteArray(), "a")))
    refused("record under another id") { seal.open(record, "b") }
    refused("record with another key") { other.open(record, "a") }
    fun sealed(plain: ByteArray) = ByteArrayOutputStream().also { out -> seal.sealingStream(out, "f").use { s -> s.write(plain) } }.toByteArray()
    fun opened(data: ByteArray, name: String = "f") = ByteArrayOutputStream().also { seal.openStream(data.inputStream(), name, it) }.toByteArray()
    for (size in listOf(0, 1, 1 shl 20, (1 shl 20) + 1, 3 * (1 shl 20) + 5)) {
        val plain = ByteArray(size) { (it % 251).toByte() }
        check("file of $size", opened(sealed(plain)).contentEquals(plain))
    }
    val two = sealed(ByteArray((1 shl 20) + 1))
    val first = 2 + 1 + 4 + 12 + (1 shl 20) + 16
    refused("file cut at a chunk") { opened(two.copyOf(first)) }
    refused("file cut inside") { opened(two.copyOf(two.size - 1)) }
    refused("file with extra bytes") { opened(two + 0) }
    refused("file under another name") { opened(two, "g") }
    refused("file altered") { opened(two.also { it[100] = (it[100] + 1).toByte() }) }
    if (failed > 0) kotlin.system.exitProcess(1)
}
