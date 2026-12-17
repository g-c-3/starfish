package com.arkly.next.store

import com.google.crypto.tink.subtle.XChaCha20Poly1305
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.FilterInputStream
import java.io.FilterOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// The four levels of Decision 818: 0 Off, 1 Good (AES-256-GCM), 2 Super (XChaCha20-Poly1305), 3 Supreme (both, separate keys).
// The first two bytes name the format and level. Pure JVM. `name` is authenticated: a record or file moved to another
// name does not open. Levels 2 and 3 authenticate the level too; level 1 keeps the bytes already stored.
class Seal(key: ByteArray, xKey: ByteArray? = null, private val level: Int = 1, private val plain: Boolean = level == 0) {
    private val key = SecretKeySpec(key.copyOf(), "AES")
    private val x = xKey?.let { require(!it.contentEquals(key)) { "the two keys must differ" }; XChaCha20Poly1305(it.copyOf()) }
    private val random = SecureRandom()

    init {
        require(level in 0..3)
        require(level < 2 || x != null)
    }

    private fun gcm(mode: Int, iv: ByteArray, aad: ByteArray) = Cipher.getInstance("AES/GCM/NoPadding").apply {
        init(mode, this@Seal.key, GCMParameterSpec(128, iv))
        updateAAD(aad)
    }

    private fun xchacha() = x ?: throw IOException("the second key is missing")

    private fun lock(plain: ByteArray, at: Int, aad: String): ByteArray {
        if (at == 0) return plain
        val bound = (if (at == 1) aad else "$aad|L$at").toByteArray(Charsets.UTF_8)
        var data = plain
        if (at != 2) {
            val iv = ByteArray(12).also(random::nextBytes)
            data = iv + gcm(Cipher.ENCRYPT_MODE, iv, bound).doFinal(data)
        }
        return if (at == 1) data else xchacha().encrypt(data, bound)
    }

    // Unsealed data is accepted only when the chosen level is Off, so a sealed record cannot be swapped for a plain one.
    private fun unlock(sealed: ByteArray, at: Int, aad: String): ByteArray {
        if (at == 0) return if (plain) sealed else throw IOException("unsealed data")
        val bound = (if (at == 1) aad else "$aad|L$at").toByteArray(Charsets.UTF_8)
        val data = if (at == 1) sealed else xchacha().decrypt(sealed, bound)
        if (at == 2) return data
        if (data.size < 28) throw IOException("damaged data")
        return gcm(Cipher.DECRYPT_MODE, data.copyOf(12), bound).doFinal(data, 12, data.size - 12)
    }

    private fun header() = byteArrayOf(1, level.toByte())

    private fun levelOf(format: Byte, at: Byte): Int {
        if (format.toInt() != 1 || at.toInt() !in 0..3) throw IOException("unknown format")
        return at.toInt()
    }

    // Level 1 files count the length without the 12-byte iv.
    private fun uncounted(at: Int) = if (at == 1) 12 else 0

    fun seal(plain: ByteArray, name: String): ByteArray = header() + lock(plain, level, "record|$name")

    fun open(sealed: ByteArray, name: String): ByteArray {
        if (sealed.size < 2) throw IOException("unknown record")
        return unlock(sealed.copyOfRange(2, sealed.size), levelOf(sealed[0], sealed[1]), "record|$name")
    }

    /** A record brought to this level; one already there is returned as it is. */
    fun reseal(sealed: ByteArray, name: String): ByteArray =
        if (sealed.size > 1 && sealed[1].toInt() == level) sealed else seal(open(sealed, name), name)

    /** A sealed file that is on the disk, not only in memory, once closed. */
    fun sealingFile(file: File, name: String): OutputStream {
        val disk = FileOutputStream(file)
        return sealingStream(object : FilterOutputStream(disk) {
            override fun write(b: ByteArray, off: Int, len: Int) = disk.write(b, off, len)
            override fun close() = disk.use { it.fd.sync() }
        }, name)
    }

    /** Brings a file to this level. The original is replaced only by a complete copy. */
    fun reseal(file: File, name: String, read: (Int) -> Unit = {}) {
        val at = file.inputStream().use { it.read(); it.read() }
        if (at == level) return
        val part = File(file.path + ".part")
        try {
            sealingFile(part, name).use { out -> Counted(file.inputStream().buffered(), read).use { openStream(it, name, out) } }
            if (!part.renameTo(file)) throw IOException("could not replace the file")
        } finally {
            part.delete()
        }
    }

    /** Encrypts in 1 MB chunks. Each chunk is bound to its place and the last is marked, so a cut file does not open. */
    fun sealingStream(target: OutputStream, name: String): OutputStream = object : OutputStream() {
        private val out = DataOutputStream(target).apply { write(header()) }
        private val buf = ByteArray(CHUNK)
        private var used = 0
        private var index = 0
        private var closed = false

        private fun chunk(last: Boolean) {
            val sealed = lock(buf.copyOf(used), level, "file|$name|${index++}|$last")
            out.writeBoolean(last)
            out.writeInt(sealed.size - uncounted(level))
            out.write(sealed)
            used = 0
        }

        override fun write(b: Int) = write(byteArrayOf(b.toByte()))
        override fun write(b: ByteArray, off: Int, len: Int) {
            var from = off
            while (from < off + len) {
                if (used == CHUNK) chunk(false) // only once more bytes follow, so the last chunk is known
                val n = minOf(CHUNK - used, off + len - from)
                b.copyInto(buf, used, from, from + n)
                used += n
                from += n
            }
        }
        override fun close() {
            if (closed) return
            closed = true
            out.use { chunk(true) }
        }
    }

    fun openStream(source: InputStream, name: String, target: OutputStream) {
        val input = DataInputStream(source)
        val at = levelOf(input.readByte(), input.readByte())
        var index = 0
        do {
            val last = input.readBoolean()
            val size = input.readInt()
            if (size !in 0..CHUNK + 72) throw IOException("damaged file")
            val sealed = ByteArray(size + uncounted(at)).also(input::readFully)
            target.write(unlock(sealed, at, "file|$name|${index++}|$last"))
        } while (!last)
        if (input.read() != -1) throw IOException("damaged file")
    }

    private companion object {
        const val CHUNK = 1 shl 20
    }
}

/** Tells how many bytes were read, for progress. */
class Counted(source: InputStream, private val read: (Int) -> Unit) : FilterInputStream(source) {
    override fun read(): Int = super.read().also { if (it >= 0) read(1) }
    override fun read(b: ByteArray, off: Int, len: Int): Int = super.read(b, off, len).also { if (it > 0) read(it) }
}
