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
    // Levels. `seal` above is level 1, the format already on the phone.
    val k = ByteArray(32) { it.toByte() }
    val x = ByteArray(32) { (it + 100).toByte() }
    val big = ByteArray((1 shl 20) + 3) { (it % 251).toByte() }
    fun file(s: Seal) = ByteArrayOutputStream().also { out -> s.sealingStream(out, "f").use { it.write(big) } }.toByteArray()
    fun read(s: Seal, data: ByteArray) = ByteArrayOutputStream().also { s.openStream(data.inputStream(), "f", it) }.toByteArray()
    for (level in 0..3) {
        val s = Seal(k, x, level)
        check("level $level record and file", String(s.open(s.seal("Note".toByteArray(), "a"), "a")) == "Note" && read(s, file(s)).contentEquals(big))
        if (level > 0) {
            check("level $level still opens level 1", String(s.open(record, "a")) == "Note ₹")
            val other = if (level == 3) 2 else 3
            refused("level $level relabelled") { s.open(s.seal("Note".toByteArray(), "a").also { it[1] = other.toByte() }, "a") }
            refused("level $level file relabelled") { read(s, file(s).also { it[1] = other.toByte() }) }
            refused("plain record at level $level") { s.open(Seal(k, x, 0).seal("forged".toByteArray(), "a"), "a") }
        }
    }
    // Changing level: a record and a file walked through every level, then a change that fails.
    val disk = java.io.File.createTempFile("seal", "").also { it.delete() }
    Seal(k, x, 1).sealingFile(disk, "f").use { it.write(big) }
    var row = Seal(k, x, 1).seal("Note".toByteArray(), "a")
    for (to in listOf(3, 0, 2, 1)) {
        val s = Seal(k, x, to, true)
        s.reseal(disk, "f")
        row = s.reseal(row, "a")
        val after = Seal(k, x, to)
        check("changed to $to", disk.inputStream().use { it.read(); it.read() } == to && read(after, disk.readBytes()).contentEquals(big) && String(after.open(row, "a")) == "Note")
    }
    val before = disk.readBytes()
    refused("change of a file under another name") { Seal(k, x, 3).reseal(disk, "g") }
    check("original kept, no part left", disk.readBytes().contentEquals(before) && !java.io.File(disk.path + ".part").exists())
    disk.delete()
    // For the libsodium check: a level 2 record in hex.
    println("L2 " + Seal(k, x, 2).seal("interop ₹".toByteArray(), "a").joinToString("") { "%02x".format(it) })
    if (failed > 0) kotlin.system.exitProcess(1)
}
