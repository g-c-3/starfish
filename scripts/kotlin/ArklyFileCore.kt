package __PACKAGE__

import com.google.crypto.tink.subtle.Hkdf
import com.google.crypto.tink.subtle.XChaCha20Poly1305
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// The stored file formats of src/js/filestore.js and levels.js, byte for byte (Decision 989). No Android imports: checked on a desktop.
//   Off      the plain bytes.
//   Good     "DZF1" | nonce prefix (8) | chunk size (4) | AES-256-GCM chunks, IV = prefix | index, AAD = index | final flag.
//   Super, Supreme  "DZF2" | level | nonce prefix (7) | chunk size (4) | chunks, each 'A' 'L' 1 level, nonce(s), ciphertext,
//            bound to "DZF2|<header hex>|<index>|<final>" under two keys derived from the file key.
private const val HEADER = 16
private val random = SecureRandom()

private fun rand(n: Int) = ByteArray(n).also { random.nextBytes(it) }
private fun int4(v: Int) = byteArrayOf((v ushr 24).toByte(), (v ushr 16).toByte(), (v ushr 8).toByte(), v.toByte())
private fun overheadOf(level: Int) = when (level) { 1 -> 16; 2 -> 44; 3 -> 72; else -> throw IllegalStateException("damaged") }

/** Seals or opens chunk [i] of one file. */
private class Chunks(private val header: ByteArray, private val level: Int, fileKey: ByteArray) {
    private val hex = header.joinToString("") { "%02x".format(it.toInt() and 255) }
    private val aes = SecretKeySpec(if (level == 1) fileKey else derive(fileKey, "arkly-level-aes-1"), "AES")
    private val chacha = if (level == 1) null else XChaCha20Poly1305(derive(fileKey, "arkly-level-xchacha-1"))

    private fun derive(root: ByteArray, info: String) = Hkdf.computeHkdf("HMACSHA256", root, ByteArray(0), info.toByteArray(), 32)

    private fun gcm(mode: Int, iv: ByteArray, aad: ByteArray, data: ByteArray, from: Int, length: Int): ByteArray {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(mode, aes, GCMParameterSpec(128, iv))
        c.updateAAD(aad)
        return c.doFinal(data, from, length)
    }

    private fun goodIv(i: Int) = header.copyOfRange(4, 12) + int4(i)
    private fun goodAad(i: Int, final: Boolean) = int4(i) + byteArrayOf(if (final) 1 else 0)
    private fun head() = byteArrayOf(0x41, 0x4c, 1, level.toByte())
    private fun bound(i: Int, final: Boolean) = head() + "DZF2|$hex|$i|${if (final) 1 else 0}".toByteArray()

    fun seal(i: Int, final: Boolean, plain: ByteArray, length: Int): ByteArray {
        if (level == 1) return gcm(Cipher.ENCRYPT_MODE, goodIv(i), goodAad(i, final), plain, 0, length)
        val ad = bound(i, final)
        var body = if (length == plain.size) plain else plain.copyOf(length)
        var iv = ByteArray(0)
        if (level == 3) { iv = rand(12); body = gcm(Cipher.ENCRYPT_MODE, iv, ad, body, 0, body.size) }
        return head() + iv + chacha!!.encrypt(body, ad)
    }

    fun open(i: Int, final: Boolean, part: ByteArray): ByteArray {
        if (level == 1) return gcm(Cipher.DECRYPT_MODE, goodIv(i), goodAad(i, final), part, 0, part.size)
        check(part.size >= overheadOf(level) && part.copyOf(4).contentEquals(head())) { "damaged" }
        val ad = bound(i, final)
        var at = 4
        var iv: ByteArray? = null
        if (level == 3) { iv = part.copyOfRange(at, at + 12); at += 12 }
        var body = chacha!!.decrypt(part.copyOfRange(at, part.size), ad)
        if (iv != null) body = gcm(Cipher.DECRYPT_MODE, iv, ad, body, 0, body.size)
        return body
    }
}

/** Writes one stored file; append() takes any sizes. [verify]: each piece is read back from disk, opened and compared. */
class ArklyFileWriter(private val file: File, private val level: Int, fileKey: ByteArray?, private val chunkSize: Int, verify: Boolean = false) {
    private val out: FileOutputStream
    private val back: RandomAccessFile?
    private val chunks: Chunks?
    private var header = ByteArray(0)
    private var pending = ByteArray(if (level == 0) 0 else chunkSize)
    private var held = 0
    private var index = 0
    private var written = 0L

    init {
        require(level in 0..3 && chunkSize > 0 && (level == 0 || fileKey?.size == 32))
        file.parentFile?.mkdirs()
        out = FileOutputStream(file)
        chunks = if (level == 0) null else {
            val magic = (if (level == 1) "DZF1" else "DZF2").toByteArray()
            val nonce = if (level == 1) rand(8) else byteArrayOf(level.toByte()) + rand(7)
            header = magic + nonce + int4(chunkSize)
            out.write(header)
            written = header.size.toLong()
            Chunks(header, level, fileKey!!)
        }
        back = if (verify) RandomAccessFile(file, "r") else null
    }

    // Writes one piece of the file; [plain] (its first [length] bytes) is what it must read back as.
    private fun put(stored: ByteArray, count: Int, plain: ByteArray, length: Int, i: Int, final: Boolean) {
        out.write(stored, 0, count)
        if (back != null) {
            val got = ByteArray(count)
            back.seek(written)
            back.readFully(got)
            val opened = chunks?.open(i, final, got) ?: got
            check(opened.contentEquals(if (length == plain.size) plain else plain.copyOf(length))) { "the copy does not match" }
        }
        written += count
    }

    private fun seal(final: Boolean) {
        val sealed = chunks!!.seal(index, final, pending, held)
        put(sealed, sealed.size, pending, held, index, final)
        index++
    }

    fun append(bytes: ByteArray, length: Int = bytes.size) {
        if (chunks == null) { put(bytes, length, bytes, length, 0, false); return }
        var at = 0
        while (at < length) {
            // A full chunk is sealed only when more follows: the last one must be sealed as final.
            if (held == chunkSize) { seal(false); held = 0 }
            val n = minOf(chunkSize - held, length - at)
            System.arraycopy(bytes, at, pending, held, n)
            held += n
            at += n
        }
    }

    fun finish() {
        if (chunks != null) seal(true)
        out.fd.sync()
        if (back != null) {
            val head = ByteArray(header.size)
            back.seek(0)
            back.readFully(head)
            check(head.contentEquals(header) && file.length() == written) { "the copy does not match" }
            back.close()
        }
        out.close()
    }

    fun abort() {
        try { back?.close() } catch (_: Exception) { }
        try { out.close() } catch (_: Exception) { }
        file.delete()
    }
}

/** Gives the plain bytes of a stored file, piece by piece. [fileKey] null: a plain file. [done] is the share of the file read. */
fun readArklyFile(file: File, fileKey: ByteArray?, sink: (ByteArray, Int) -> Unit, done: (Double) -> Unit) {
    val size = file.length()
    if (fileKey == null) {
        FileInputStream(file).use { input ->
            val buffer = ByteArray(1 shl 20)
            var at = 0L
            while (true) {
                val n = input.read(buffer)
                if (n < 0) break
                sink(buffer, n)
                at += n
                done(if (size == 0L) 1.0 else at.toDouble() / size)
            }
            check(at == size) { "short read" }
        }
        return
    }
    RandomAccessFile(file, "r").use { input ->
        check(size >= HEADER + 16) { "damaged" }
        val header = ByteArray(HEADER).also { input.readFully(it) }
        val magic = String(header, 0, 4, Charsets.US_ASCII)
        check(magic == "DZF1" || magic == "DZF2") { "damaged" }
        val level = if (magic == "DZF1") 1 else header[4].toInt()
        check(magic == "DZF1" || level == 2 || level == 3) { "damaged" }
        val chunkSize = header.drop(12).fold(0L) { a, b -> (a shl 8) or (b.toLong() and 255) }
        check(chunkSize in 1L..(1L shl 24)) { "damaged" }
        val overhead = overheadOf(level)
        val sealed = chunkSize + overhead
        val body = size - HEADER
        val count = (body + sealed - 1) / sealed
        check(body - (count - 1) * sealed >= overhead) { "damaged" }
        val chunks = Chunks(header, level, fileKey)
        for (i in 0 until count.toInt()) {
            val part = ByteArray(minOf(sealed, body - i * sealed).toInt())
            input.readFully(part)
            val plain = chunks.open(i, i + 1L == count, part)
            sink(plain, plain.size)
            done((i + 1.0) / count)
        }
    }
}

/** The source of a rewrite could not be read or decrypted (the destination was not at fault). */
class ArklySourceException(cause: Throwable) : Exception(cause.message ?: "unreadable", cause)

private class SinkFailure(val reason: Throwable) : RuntimeException(reason)

/**
 * Writes [from] again as [to] at [level], each piece read back and compared as it is written, so the share done rises evenly.
 * A failure removes [to].
 */
fun rewriteArklyFile(from: File, fromKey: ByteArray?, to: File, level: Int, toKey: ByteArray?, chunkSize: Int, progress: (Double) -> Unit) {
    var writer: ArklyFileWriter? = null
    try {
        val w = ArklyFileWriter(to, level, toKey, chunkSize, verify = true).also { writer = it }
        try {
            readArklyFile(from, fromKey, { bytes, n ->
                try { w.append(bytes, n) } catch (e: Throwable) { throw SinkFailure(e) }
            }, { progress(it) })
        } catch (e: SinkFailure) {
            throw e.reason
        } catch (e: Exception) {
            throw ArklySourceException(e)
        }
        w.finish()
    } catch (e: Throwable) {
        writer?.abort()
        throw e
    }
}
